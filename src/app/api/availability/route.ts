import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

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

export async function GET(request: Request) {
  const url = new URL(request.url);
  const parsed = z
    .object({
      branchId: z.string().min(1).max(64).optional(),
      branchSlug: z
        .string()
        .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
        .max(80)
        .optional(),
      checkIn: dateSchema,
      checkOut: dateSchema,
    })
    .refine((value) => Boolean(value.branchId || value.branchSlug))
    .safeParse({
      branchId: url.searchParams.get("branchId") ?? undefined,
      branchSlug: url.searchParams.get("branch") ?? undefined,
      checkIn: url.searchParams.get("checkIn"),
      checkOut: url.searchParams.get("checkOut"),
    });

  if (!parsed.success)
    return NextResponse.json(
      { error: "Provide a branch and valid check-in and check-out dates." },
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
    const branch = await prisma.branch.findFirst({
      where: {
        isActive: true,
        ...(parsed.data.branchId
          ? { id: parsed.data.branchId }
          : { slug: parsed.data.branchSlug }),
      },
      select: {
        id: true,
        currency: true,
        settings: { select: { taxRate: true, serviceChargeRate: true } },
      },
    });
    if (!branch)
      return NextResponse.json(
        { error: "This branch is not available for online date requests." },
        { status: 404 },
      );

    const rooms = await prisma.room.findMany({
      where: {
        branchId: branch.id,
        status: "AVAILABLE",
        category: { isActive: true },
        reservations: {
          none: {
            reservation: {
              is: {
                status: { in: ["PENDING", "CONFIRMED", "CHECKED_IN"] },
                checkIn: { lt: checkOut },
                checkOut: { gt: checkIn },
              },
            },
          },
        },
        maintenancePeriods: {
          none: { startDate: { lt: checkOut }, endDate: { gt: checkIn } },
        },
      },
      select: {
        id: true,
        name: true,
        maxOccupancy: true,
        category: {
          select: {
            id: true,
            name: true,
            description: true,
            baseRate: true,
            maxOccupancy: true,
            bedConfiguration: true,
            seasonalPricing: {
              where: { startDate: { lt: checkOut }, endDate: { gt: checkIn } },
              orderBy: { startDate: "desc" },
              select: { startDate: true, endDate: true, nightlyRate: true },
            },
          },
        },
      },
      orderBy: [{ category: { name: "asc" } }, { name: "asc" }],
    });

    const availableRooms = rooms.map(({ category, ...room }) => {
      const nightlyRates = Array.from({ length: nights }, (_, index) => {
        const stayDate = new Date(checkIn.getTime() + index * 86_400_000);
        const seasonalRate = category.seasonalPricing.find(
          (rate) => rate.startDate <= stayDate && rate.endDate > stayDate,
        );
        return {
          stayDate: stayDate.toISOString().slice(0, 10),
          rate: (seasonalRate?.nightlyRate ?? category.baseRate).toString(),
        };
      });
      const subtotal = nightlyRates.reduce(
        (sum, rate) => sum.plus(rate.rate),
        new Prisma.Decimal(0),
      );
      const taxAmount = subtotal
        .mul(branch.settings?.taxRate ?? 0)
        .div(100)
        .toDecimalPlaces(2);
      const serviceCharge = subtotal
        .mul(branch.settings?.serviceChargeRate ?? 0)
        .div(100)
        .toDecimalPlaces(2);
      return {
        ...room,
        category: {
          id: category.id,
          name: category.name,
          description: category.description,
          maxOccupancy: category.maxOccupancy,
          bedConfiguration: category.bedConfiguration,
        },
        nightlyRates,
        subtotal: subtotal.toString(),
        taxAmount: taxAmount.toString(),
        serviceCharge: serviceCharge.toString(),
        totalAmount: subtotal.plus(taxAmount).plus(serviceCharge).toString(),
        currency: branch.currency,
      };
    });

    return NextResponse.json({
      rooms: availableRooms,
      currency: branch.currency,
      checkIn: parsed.data.checkIn,
      checkOut: parsed.data.checkOut,
    });
  } catch {
    return NextResponse.json(
      {
        error:
          "The local database is unavailable. Check DATABASE_URL and start PostgreSQL.",
      },
      { status: 503 },
    );
  }
}
