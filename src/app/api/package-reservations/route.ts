import { Prisma } from "@prisma/client";
import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const bookingSchema = z.object({
  packageId: z.string().min(1).max(64),
  visitDate: dateSchema,
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  durationHours: z.number().int().min(1).max(8),
  adults: z.number().int().min(1).max(30),
  children: z.number().int().min(0).max(30),
  notes: z.string().trim().max(1000).optional(),
});

function dateOnly(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
    ? null
    : date;
}

function timeMinutes(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function packageWindow(value: string) {
  const match = /^(\d{2}:\d{2})-(\d{2}:\d{2})$/.exec(value);
  if (!match) return null;
  const start = timeMinutes(match[1]);
  const end = timeMinutes(match[2]);
  return end > start ? { start, end } : null;
}

function todayInColombo() {
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
  }).format(new Date());
  return new Date(`${day}T00:00:00.000Z`);
}

function reservationPayload(reservation: {
  id: string;
  visitDate: Date;
  startTime: string;
  durationHours: number;
  guestCount: number;
  status: string;
  totalAmount: Prisma.Decimal;
  branch: { currency: string };
  package: { name: string };
}) {
  return {
    id: reservation.id,
    bookingReference: `PD-${reservation.id.slice(-8).toUpperCase()}`,
    packageName: reservation.package.name,
    visitDate: reservation.visitDate.toISOString().slice(0, 10),
    startTime: reservation.startTime,
    durationHours: reservation.durationHours,
    guestCount: reservation.guestCount,
    status: reservation.status,
    totalAmount: reservation.totalAmount.toString(),
    currency: reservation.branch.currency,
    paymentStatus: "UNPAID",
  };
}

export async function POST(request: Request) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      {
        error:
          "Sign in or create a guest account before requesting a day-out booking.",
      },
      { status: 401 },
    );
  if (user.role !== "CUSTOMER")
    return NextResponse.json(
      { error: "Only guest accounts can request package bookings." },
      { status: 403 },
    );

  const idempotencyKey = request.headers.get("Idempotency-Key");
  if (!idempotencyKey || !z.string().uuid().safeParse(idempotencyKey).success) {
    return NextResponse.json(
      { error: "A valid Idempotency-Key UUID is required." },
      { status: 400 },
    );
  }

  const parsed = bookingSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return NextResponse.json(
      { error: "Complete the package, date, time and guest details." },
      { status: 400 },
    );
  const visitDate = dateOnly(parsed.data.visitDate);
  const guestCount = parsed.data.adults + parsed.data.children;
  if (!visitDate || visitDate < todayInColombo() || guestCount < 1) {
    return NextResponse.json(
      { error: "Choose a valid future visit date and at least one guest." },
      { status: 400 },
    );
  }

  try {
    const existing = await prisma.packageReservation.findUnique({
      where: { idempotencyKey },
      include: {
        package: { select: { name: true } },
        branch: { select: { currency: true } },
      },
    });
    if (existing) {
      if (existing.guestId !== user.id)
        return NextResponse.json(
          { error: "This request key is already in use." },
          { status: 409 },
        );
      return NextResponse.json({ reservation: reservationPayload(existing) });
    }

    const reservation = await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${parsed.data.packageId}:${parsed.data.visitDate}`}))`;
        const packageItem = await tx.package.findFirst({
          where: {
            id: parsed.data.packageId,
            isActive: true,
            branch: {
              isActive: true,
              settings: { is: { allowOnlineRequests: true } },
            },
          },
          include: { branch: { select: { id: true, currency: true } } },
        });
        if (!packageItem) throw new Error("PACKAGE_UNAVAILABLE");

        const dayStart = visitDate;
        const dayEnd = new Date(dayStart.getTime() + 86_400_000);
        if (
          (packageItem.startsAt && packageItem.startsAt >= dayEnd) ||
          (packageItem.endsAt && packageItem.endsAt < dayStart)
        )
          throw new Error("DATE_UNAVAILABLE");
        if (guestCount > packageItem.capacity)
          throw new Error("CAPACITY_EXCEEDED");

        const window = packageWindow(packageItem.operatingHours);
        const start = timeMinutes(parsed.data.startTime);
        const end = start + parsed.data.durationHours * 60;
        if (!window || start < window.start || end > window.end)
          throw new Error("OUTSIDE_HOURS");

        const activeReservations = await tx.packageReservation.findMany({
          where: {
            packageId: packageItem.id,
            visitDate,
            status: { notIn: ["CANCELLED", "REJECTED"] },
          },
          select: { startTime: true, durationHours: true, guestCount: true },
        });
        const overlappingGuests = activeReservations.reduce((sum, item) => {
          const existingStart = timeMinutes(item.startTime);
          const existingEnd = existingStart + item.durationHours * 60;
          return Math.max(start, existingStart) < Math.min(end, existingEnd)
            ? sum + item.guestCount
            : sum;
        }, 0);
        if (overlappingGuests + guestCount > packageItem.capacity)
          throw new Error("CAPACITY_EXCEEDED");

        const multiplier =
          packageItem.packageType === "POOL" ? parsed.data.durationHours : 1;
        const totalAmount = new Prisma.Decimal(packageItem.basePrice)
          .mul(parsed.data.adults)
          .plus(
            new Prisma.Decimal(packageItem.childPrice).mul(
              parsed.data.children,
            ),
          )
          .mul(multiplier)
          .toDecimalPlaces(2);
        const record = await tx.packageReservation.create({
          data: {
            idempotencyKey,
            packageId: packageItem.id,
            branchId: packageItem.branchId,
            guestId: user.id,
            visitDate,
            startTime: parsed.data.startTime,
            durationHours: parsed.data.durationHours,
            adults: parsed.data.adults,
            children: parsed.data.children,
            guestCount,
            totalAmount,
            notes: parsed.data.notes || null,
          },
          include: {
            package: { select: { name: true } },
            branch: { select: { currency: true } },
          },
        });
        return record;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    return NextResponse.json(
      { reservation: reservationPayload(reservation) },
      { status: 201 },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "PACKAGE_UNAVAILABLE")
      return NextResponse.json(
        { error: "This package or branch is not accepting online bookings." },
        { status: 404 },
      );
    if (message === "DATE_UNAVAILABLE")
      return NextResponse.json(
        { error: "This package is not available on the selected date." },
        { status: 409 },
      );
    if (message === "CAPACITY_EXCEEDED")
      return NextResponse.json(
        {
          error:
            "There is not enough capacity for that time. Reduce the guest count or choose another time.",
        },
        { status: 409 },
      );
    if (message === "OUTSIDE_HOURS")
      return NextResponse.json(
        { error: "Choose a time within this package’s operating hours." },
        { status: 400 },
      );
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const existing = await prisma.packageReservation
        .findUnique({
          where: { idempotencyKey },
          include: {
            package: { select: { name: true } },
            branch: { select: { currency: true } },
          },
        })
        .catch(() => null);
      if (existing?.guestId === user.id)
        return NextResponse.json({ reservation: reservationPayload(existing) });
      return NextResponse.json(
        { error: "This booking request conflicts with an existing request." },
        { status: 409 },
      );
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2034"
    )
      return NextResponse.json(
        {
          error:
            "Capacity changed while saving. Refresh the package and try again.",
        },
        { status: 409 },
      );
    return NextResponse.json(
      { error: "The local database could not save this booking." },
      { status: 503 },
    );
  }
}
