import { Prisma } from "@prisma/client";
import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const reservationSchema = z.object({
  branchId: z.string().min(1).max(64),
  roomId: z.string().min(1).max(64),
  checkIn: dateSchema,
  checkOut: dateSchema,
  adults: z.number().int().min(1).max(12),
  children: z.number().int().min(0).max(12),
  guestNotes: z.string().trim().max(1000).optional(),
});

function toDate(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
    ? null
    : date;
}

function todayInColombo() {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
  }).format(new Date());
  return new Date(`${today}T00:00:00.000Z`);
}

export async function POST(request: Request) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in before requesting a reservation." },
      { status: 401 },
    );

  const idempotencyKey = request.headers.get("Idempotency-Key");
  if (!idempotencyKey || !z.string().uuid().safeParse(idempotencyKey).success) {
    return NextResponse.json(
      {
        error:
          "Send a valid Idempotency-Key UUID so retries cannot create duplicate reservations.",
      },
      { status: 400 },
    );
  }

  const parsed = reservationSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return NextResponse.json(
      { error: "Reservation details are incomplete or invalid." },
      { status: 400 },
    );
  const checkIn = toDate(parsed.data.checkIn);
  const checkOut = toDate(parsed.data.checkOut);
  const nights =
    checkIn && checkOut
      ? (checkOut.getTime() - checkIn.getTime()) / 86_400_000
      : 0;
  if (
    !checkIn ||
    !checkOut ||
    nights < 1 ||
    nights > 90 ||
    checkIn < todayInColombo()
  ) {
    return NextResponse.json(
      {
        error:
          "Choose a future check-in date and a check-out date within 90 nights.",
      },
      { status: 400 },
    );
  }

  try {
    const existing = await prisma.reservation.findUnique({
      where: { idempotencyKey },
    });
    if (existing) {
      if (existing.guestId !== user.id)
        return NextResponse.json(
          { error: "This request key is already in use." },
          { status: 409 },
        );
      return NextResponse.json({
        reservation: {
          id: existing.id,
          bookingReference: existing.bookingReference,
          status: existing.status,
          totalAmount: existing.totalAmount.toString(),
          currency: existing.currency,
        },
      });
    }

    const reservation = await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${parsed.data.roomId}))`;

        const room = await tx.room.findFirst({
          where: {
            id: parsed.data.roomId,
            branchId: parsed.data.branchId,
            status: "AVAILABLE",
            category: { isActive: true },
          },
          include: { category: true, branch: { include: { settings: true } } },
        });
        if (!room || !room.branch.isActive) throw new Error("ROOM_UNAVAILABLE");

        const maxOccupancy = room.maxOccupancy ?? room.category.maxOccupancy;
        if (parsed.data.adults + parsed.data.children > maxOccupancy)
          throw new Error("CAPACITY_EXCEEDED");

        const overlappingReservation = await tx.reservationRoom.findFirst({
          where: {
            roomId: room.id,
            reservation: {
              is: {
                status: { in: ["PENDING", "CONFIRMED", "CHECKED_IN"] },
                checkIn: { lt: checkOut },
                checkOut: { gt: checkIn },
              },
            },
          },
          select: { id: true },
        });
        const maintenance = await tx.roomMaintenancePeriod.findFirst({
          where: {
            roomId: room.id,
            startDate: { lt: checkOut },
            endDate: { gt: checkIn },
          },
          select: { id: true },
        });
        if (overlappingReservation || maintenance)
          throw new Error("ROOM_UNAVAILABLE");

        const seasonalPricing = await tx.seasonalPricing.findMany({
          where: {
            categoryId: room.categoryId,
            startDate: { lt: checkOut },
            endDate: { gt: checkIn },
          },
          orderBy: { startDate: "desc" },
        });
        const nightlyRates = Array.from({ length: nights }, (_, index) => {
          const stayDate = new Date(checkIn.getTime() + index * 86_400_000);
          const seasonalRate = seasonalPricing.find(
            (rate) => rate.startDate <= stayDate && rate.endDate > stayDate,
          );
          return {
            stayDate,
            rate: seasonalRate?.nightlyRate ?? room.category.baseRate,
          };
        });
        const subtotal = nightlyRates.reduce(
          (sum, rate) => sum.plus(rate.rate),
          new Prisma.Decimal(0),
        );
        const taxRate = room.branch.settings?.taxRate ?? new Prisma.Decimal(0);
        const serviceRate =
          room.branch.settings?.serviceChargeRate ?? new Prisma.Decimal(0);
        const taxAmount = subtotal.mul(taxRate).div(100).toDecimalPlaces(2);
        const serviceCharge = subtotal
          .mul(serviceRate)
          .div(100)
          .toDecimalPlaces(2);
        const totalAmount = subtotal.plus(taxAmount).plus(serviceCharge);
        const bookingReference = `AR-${randomBytes(6).toString("hex").toUpperCase()}`;
        return tx.reservation.create({
          data: {
            bookingReference,
            idempotencyKey,
            branchId: room.branchId,
            guestId: user.id,
            status: "PENDING",
            checkIn,
            checkOut,
            adults: parsed.data.adults,
            children: parsed.data.children,
            guestNotes: parsed.data.guestNotes,
            subtotal,
            taxAmount,
            serviceCharge,
            totalAmount,
            currency: room.branch.currency,
            rooms: {
              create: {
                roomId: room.id,
                nightlyRate: room.category.baseRate,
                nightRates: {
                  create: nightlyRates.map(({ stayDate, rate }) => ({
                    stayDate,
                    nightlyRate: rate,
                  })),
                },
              },
            },
            history: {
              create: {
                toStatus: "PENDING",
                note: "Created by the guest reservation request.",
              },
            },
          },
          select: {
            id: true,
            bookingReference: true,
            status: true,
            totalAmount: true,
            currency: true,
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    return NextResponse.json(
      {
        reservation: {
          ...reservation,
          totalAmount: reservation.totalAmount.toString(),
        },
      },
      { status: 201 },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "ROOM_UNAVAILABLE")
      return NextResponse.json(
        { error: "That room is no longer available for the selected dates." },
        { status: 409 },
      );
    if (message === "CAPACITY_EXCEEDED")
      return NextResponse.json(
        { error: "The guest count exceeds the room capacity." },
        { status: 400 },
      );
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const existing = await prisma.reservation
        .findUnique({ where: { idempotencyKey } })
        .catch(() => null);
      if (existing?.guestId === user.id) {
        return NextResponse.json({
          reservation: {
            id: existing.id,
            bookingReference: existing.bookingReference,
            status: existing.status,
            totalAmount: existing.totalAmount.toString(),
            currency: existing.currency,
          },
        });
      }
      return NextResponse.json(
        {
          error: "This reservation request conflicts with an existing request.",
        },
        { status: 409 },
      );
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2034"
    ) {
      return NextResponse.json(
        {
          error:
            "Availability changed while saving. Check the dates and try again.",
        },
        { status: 409 },
      );
    }
    return NextResponse.json(
      {
        error:
          "The local database is unavailable. Check DATABASE_URL and start PostgreSQL.",
      },
      { status: 503 },
    );
  }
}
