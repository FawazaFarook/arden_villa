import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  accessibleBranchIds,
  canAccessBranch,
  canManageOperations,
  getCurrentUser,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const money = z
  .union([z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/), z.literal("")])
  .optional();
const venueSchema = z.object({
  branchId: z.string().min(1).max(64),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).optional(),
  capacity: z.number().int().min(1).max(1000),
  hourlyRate: money,
  halfDayRate: money,
  fullDayRate: money,
});

function paidAmount(
  payments: Array<{
    amount: Prisma.Decimal;
    status: string;
    refunds: Array<{ amount: Prisma.Decimal }>;
  }>,
) {
  return payments.reduce((sum, payment) => {
    if (!["PAID", "PARTIALLY_REFUNDED"].includes(payment.status)) return sum;
    const refunded = payment.refunds.reduce(
      (refundSum, refund) => refundSum.plus(refund.amount),
      new Prisma.Decimal(0),
    );
    return sum.plus(payment.amount.minus(refunded));
  }, new Prisma.Decimal(0));
}

export async function GET() {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to manage event bookings." },
      { status: 401 },
    );
  if (!canManageOperations(user.role))
    return NextResponse.json(
      { error: "You do not have permission to manage events." },
      { status: 403 },
    );
  const branchIds = accessibleBranchIds(user);
  const where = branchIds === null ? {} : { branchId: { in: branchIds } };
  const branchWhere = branchIds === null ? {} : { id: { in: branchIds } };

  try {
    const [venues, reservations, branches] = await Promise.all([
      prisma.eventVenue.findMany({
        where,
        orderBy: [
          { isActive: "desc" },
          { branch: { name: "asc" } },
          { name: "asc" },
        ],
        include: { branch: { select: { name: true, currency: true } } },
      }),
      prisma.eventReservation.findMany({
        where,
        orderBy: { startsAt: "desc" },
        take: 100,
        include: {
          venue: { select: { name: true } },
          branch: { select: { name: true, currency: true } },
          guest: { select: { fullName: true, email: true, phone: true } },
          payments: { include: { refunds: { select: { amount: true } } } },
        },
      }),
      prisma.branch.findMany({
        where: { ...branchWhere, isActive: true },
        orderBy: { name: "asc" },
        select: { id: true, name: true, currency: true },
      }),
    ]);
    return NextResponse.json({
      branches,
      venues: venues.map((venue) => ({
        id: venue.id,
        branchId: venue.branchId,
        branch: venue.branch,
        name: venue.name,
        description: venue.description,
        capacity: venue.capacity,
        hourlyRate: venue.hourlyRate?.toString() ?? "",
        halfDayRate: venue.halfDayRate?.toString() ?? "",
        fullDayRate: venue.fullDayRate?.toString() ?? "",
        isActive: venue.isActive,
      })),
      reservations: reservations.map((reservation) => {
        const paid = paidAmount(reservation.payments);
        const due = reservation.quotedPrice
          ? new Prisma.Decimal(reservation.quotedPrice)
              .minus(paid)
              .toDecimalPlaces(2)
          : null;
        return {
          id: reservation.id,
          title: reservation.title,
          eventType: reservation.eventType,
          startsAt: reservation.startsAt.toISOString(),
          endsAt: reservation.endsAt.toISOString(),
          guestCount: reservation.guestCount,
          status: reservation.status,
          quotedPrice: reservation.quotedPrice?.toString() ?? "",
          paymentStatus:
            due === null
              ? "UNQUOTED"
              : due.lte(0)
                ? "PAID"
                : paid.gt(0)
                  ? "PARTIALLY_PAID"
                  : "UNPAID",
          due: due?.toString() ?? "",
          notes: reservation.notes,
          venue: reservation.venue,
          branch: reservation.branch,
          guest: reservation.guest,
        };
      }),
    });
  } catch {
    return NextResponse.json(
      { error: "The local database could not load event records." },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to manage event venues." },
      { status: 401 },
    );
  if (!canManageOperations(user.role))
    return NextResponse.json(
      { error: "You do not have permission to manage event venues." },
      { status: 403 },
    );
  const parsed = venueSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      { error: "Complete the venue name, branch and guest capacity." },
      { status: 400 },
    );
  if (!canAccessBranch(user, parsed.data.branchId))
    return NextResponse.json(
      { error: "This branch is outside your access." },
      { status: 403 },
    );
  const rates = [
    parsed.data.hourlyRate,
    parsed.data.halfDayRate,
    parsed.data.fullDayRate,
  ].map((value) => (value ? new Prisma.Decimal(value) : null));
  if (rates.some((rate) => rate?.lt(0)) || rates.every((rate) => rate === null))
    return NextResponse.json(
      { error: "Enter at least one non-negative venue rate." },
      { status: 400 },
    );

  try {
    const branch = await prisma.branch.findFirst({
      where: { id: parsed.data.branchId, isActive: true },
      select: { id: true },
    });
    if (!branch)
      return NextResponse.json(
        { error: "Choose an active branch." },
        { status: 400 },
      );
    const venue = await prisma.eventVenue.create({
      data: {
        branchId: branch.id,
        name: parsed.data.name,
        description: parsed.data.description || null,
        capacity: parsed.data.capacity,
        hourlyRate: rates[0],
        halfDayRate: rates[1],
        fullDayRate: rates[2],
      },
      select: { id: true },
    });
    return NextResponse.json({ venueId: venue.id }, { status: 201 });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    )
      return NextResponse.json(
        { error: "A venue with this name already exists at that branch." },
        { status: 409 },
      );
    return NextResponse.json(
      { error: "The local database could not save this venue." },
      { status: 503 },
    );
  }
}
