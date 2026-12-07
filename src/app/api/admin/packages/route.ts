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

const moneySchema = z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/);
const dateSchema = z
  .union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal("")])
  .optional();
const packageSchema = z.object({
  branchId: z.string().min(1).max(64),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).optional(),
  packageType: z.enum(["POOL", "DAY_OUT", "SPECIAL_EVENT"]),
  adultPrice: moneySchema,
  childPrice: moneySchema,
  capacity: z.number().int().min(1).max(500),
  operatingHours: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/),
  imageUrl: z.union([z.string().url().max(2048), z.literal("")]).optional(),
  startsAt: dateSchema,
  endsAt: dateSchema,
  inclusions: z.array(z.string().trim().min(1).max(200)).max(20),
});

function dateValue(value?: string) {
  if (!value) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
    ? null
    : date;
}

function packageSummary(item: {
  id: string;
  branchId: string;
  name: string;
  description: string | null;
  packageType: string;
  basePrice: Prisma.Decimal;
  childPrice: Prisma.Decimal;
  capacity: number;
  operatingHours: string;
  imageUrl: string | null;
  isActive: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
  branch: { name: string; currency: string };
  inclusions: Array<{ id: string; description: string }>;
  reservations: Array<{
    id: string;
    visitDate: Date;
    startTime: string;
    durationHours: number;
    adults: number;
    children: number;
    guestCount: number;
    status: string;
    totalAmount: Prisma.Decimal;
    notes: string | null;
    createdAt: Date;
    guest: { fullName: string; email: string };
    payments: Array<{
      amount: Prisma.Decimal;
      status: string;
      refunds: Array<{ amount: Prisma.Decimal }>;
    }>;
  }>;
}) {
  return {
    id: item.id,
    branchId: item.branchId,
    branch: item.branch,
    name: item.name,
    description: item.description,
    packageType: item.packageType,
    adultPrice: item.basePrice.toString(),
    childPrice: item.childPrice.toString(),
    capacity: item.capacity,
    operatingHours: item.operatingHours,
    imageUrl: item.imageUrl,
    isActive: item.isActive,
    startsAt: item.startsAt?.toISOString().slice(0, 10) ?? "",
    endsAt: item.endsAt?.toISOString().slice(0, 10) ?? "",
    inclusions: item.inclusions.map((inclusion) => inclusion.description),
    reservations: item.reservations.map((reservation) => {
      const paid = reservation.payments.reduce((sum, payment) => {
        const refunds = payment.refunds.reduce(
          (refundTotal, refund) => refundTotal.plus(refund.amount),
          new Prisma.Decimal(0),
        );
        return ["PAID", "PARTIALLY_REFUNDED"].includes(payment.status)
          ? sum.plus(payment.amount.minus(refunds))
          : sum;
      }, new Prisma.Decimal(0));
      const due = new Prisma.Decimal(reservation.totalAmount)
        .minus(paid)
        .toDecimalPlaces(2);
      return {
        id: reservation.id,
        bookingReference: `PD-${reservation.id.slice(-8).toUpperCase()}`,
        visitDate: reservation.visitDate.toISOString().slice(0, 10),
        startTime: reservation.startTime,
        durationHours: reservation.durationHours,
        adults: reservation.adults,
        children: reservation.children,
        guestCount: reservation.guestCount,
        status: reservation.status,
        totalAmount: reservation.totalAmount.toString(),
        paymentStatus: due.lte(0)
          ? "PAID"
          : paid.gt(0)
            ? "PARTIALLY_PAID"
            : "UNPAID",
        due: due.toString(),
        notes: reservation.notes,
        createdAt: reservation.createdAt,
        guest: reservation.guest,
      };
    }),
  };
}

export async function GET() {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to manage package bookings." },
      { status: 401 },
    );
  if (!canManageOperations(user.role))
    return NextResponse.json(
      { error: "You do not have permission to manage packages." },
      { status: 403 },
    );

  const branchIds = accessibleBranchIds(user);
  const branchFilter = branchIds === null ? {} : { id: { in: branchIds } };
  try {
    const [packages, branches] = await Promise.all([
      prisma.package.findMany({
        where: branchIds === null ? {} : { branchId: { in: branchIds } },
        orderBy: [
          { isActive: "desc" },
          { branch: { name: "asc" } },
          { name: "asc" },
        ],
        include: {
          branch: { select: { name: true, currency: true } },
          inclusions: {
            orderBy: { sortOrder: "asc" },
            select: { id: true, description: true },
          },
          reservations: {
            orderBy: [{ visitDate: "desc" }, { startTime: "desc" }],
            take: 100,
            include: {
              guest: { select: { fullName: true, email: true } },
              payments: { include: { refunds: { select: { amount: true } } } },
            },
          },
        },
      }),
      prisma.branch.findMany({
        where: { ...branchFilter, isActive: true },
        orderBy: { name: "asc" },
        select: { id: true, name: true, currency: true },
      }),
    ]);
    return NextResponse.json({
      packages: packages.map(packageSummary),
      branches,
    });
  } catch {
    return NextResponse.json(
      { error: "The local database could not load package records." },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to manage packages." },
      { status: 401 },
    );
  if (!canManageOperations(user.role))
    return NextResponse.json(
      { error: "You do not have permission to manage packages." },
      { status: 403 },
    );
  const parsed = packageSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return NextResponse.json(
      { error: "Complete all required package fields with valid values." },
      { status: 400 },
    );
  if (!canAccessBranch(user, parsed.data.branchId))
    return NextResponse.json(
      { error: "This branch is outside your access." },
      { status: 403 },
    );
  const adultPrice = new Prisma.Decimal(parsed.data.adultPrice);
  const childPrice = new Prisma.Decimal(parsed.data.childPrice);
  const startsAt = dateValue(parsed.data.startsAt);
  const endsAt = dateValue(parsed.data.endsAt);
  if (
    adultPrice.lte(0) ||
    childPrice.lt(0) ||
    (parsed.data.startsAt && !startsAt) ||
    (parsed.data.endsAt && !endsAt) ||
    (startsAt && endsAt && endsAt < startsAt)
  ) {
    return NextResponse.json(
      {
        error:
          "Prices and availability dates must be valid, and the adult price must be greater than zero.",
      },
      { status: 400 },
    );
  }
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
    const item = await prisma.package.create({
      data: {
        branchId: branch.id,
        name: parsed.data.name,
        description: parsed.data.description || null,
        packageType: parsed.data.packageType,
        basePrice: adultPrice,
        childPrice,
        capacity: parsed.data.capacity,
        operatingHours: parsed.data.operatingHours,
        imageUrl: parsed.data.imageUrl || null,
        startsAt,
        endsAt,
        inclusions: {
          create: parsed.data.inclusions.map((description, sortOrder) => ({
            description,
            sortOrder,
          })),
        },
      },
      select: { id: true },
    });
    return NextResponse.json({ packageId: item.id }, { status: 201 });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    )
      return NextResponse.json(
        { error: "A package with this name already exists at that branch." },
        { status: 409 },
      );
    return NextResponse.json(
      { error: "The local database could not save this package." },
      { status: 503 },
    );
  }
}
