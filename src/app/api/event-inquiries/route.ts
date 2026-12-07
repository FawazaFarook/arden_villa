import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const inquirySchema = z.object({
  venueId: z.string().min(1).max(64),
  title: z.string().trim().min(2).max(120),
  eventType: z.enum([
    "BIRTHDAY",
    "PRIVATE_GATHERING",
    "FAMILY",
    "CORPORATE",
    "SPECIAL_OCCASION",
  ]),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  guestCount: z.number().int().min(1).max(500),
  notes: z.string().trim().max(1500).optional(),
});

export async function POST(request: Request) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      {
        error:
          "Sign in or create a guest account before requesting an event quote.",
      },
      { status: 401 },
    );
  if (user.role !== "CUSTOMER")
    return NextResponse.json(
      { error: "Only guest accounts can request event bookings." },
      { status: 403 },
    );

  const idempotencyKey = request.headers.get("Idempotency-Key");
  if (!idempotencyKey || !z.string().uuid().safeParse(idempotencyKey).success)
    return NextResponse.json(
      { error: "A valid Idempotency-Key UUID is required." },
      { status: 400 },
    );
  const parsed = inquirySchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return NextResponse.json(
      { error: "Complete the venue, event, date and guest details." },
      { status: 400 },
    );

  const startsAt = new Date(parsed.data.startsAt);
  const endsAt = new Date(parsed.data.endsAt);
  const now = Date.now();
  const duration = endsAt.getTime() - startsAt.getTime();
  if (
    startsAt.getTime() < now ||
    duration <= 0 ||
    duration > 16 * 60 * 60 * 1000
  ) {
    return NextResponse.json(
      {
        error:
          "Choose a future event time with a duration no longer than 16 hours.",
      },
      { status: 400 },
    );
  }

  try {
    const existing = await prisma.eventReservation.findUnique({
      where: { idempotencyKey },
      include: {
        venue: { select: { name: true } },
        branch: { select: { currency: true } },
      },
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
          venueName: existing.venue.name,
          title: existing.title,
          status: existing.status,
          quotedPrice: existing.quotedPrice?.toString() ?? null,
          currency: existing.branch.currency,
        },
      });
    }

    const reservation = await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${parsed.data.venueId}:${startsAt.toISOString().slice(0, 10)}`}))`;
        const venue = await tx.eventVenue.findFirst({
          where: {
            id: parsed.data.venueId,
            isActive: true,
            branch: {
              isActive: true,
              settings: { is: { allowOnlineRequests: true } },
            },
          },
          select: {
            id: true,
            branchId: true,
            capacity: true,
            branch: { select: { currency: true } },
          },
        });
        if (!venue) throw new Error("VENUE_UNAVAILABLE");
        if (parsed.data.guestCount > venue.capacity)
          throw new Error("CAPACITY_EXCEEDED");

        const overlapping = await tx.eventReservation.findFirst({
          where: {
            venueId: venue.id,
            status: { in: ["INQUIRY", "QUOTED", "CONFIRMED"] },
            startsAt: { lt: endsAt },
            endsAt: { gt: startsAt },
          },
          select: { id: true },
        });
        if (overlapping) throw new Error("VENUE_UNAVAILABLE");

        return tx.eventReservation.create({
          data: {
            idempotencyKey,
            branchId: venue.branchId,
            venueId: venue.id,
            guestId: user.id,
            title: parsed.data.title,
            eventType: parsed.data.eventType,
            startsAt,
            endsAt,
            guestCount: parsed.data.guestCount,
            notes: parsed.data.notes || null,
          },
          include: {
            venue: { select: { name: true } },
            branch: { select: { currency: true } },
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    return NextResponse.json(
      {
        reservation: {
          id: reservation.id,
          venueName: reservation.venue.name,
          title: reservation.title,
          status: reservation.status,
          quotedPrice: reservation.quotedPrice?.toString() ?? null,
          currency: reservation.branch.currency,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "VENUE_UNAVAILABLE")
      return NextResponse.json(
        { error: "This venue or time is no longer available." },
        { status: 409 },
      );
    if (message === "CAPACITY_EXCEEDED")
      return NextResponse.json(
        { error: "The guest count exceeds this venue’s capacity." },
        { status: 400 },
      );
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const existing = await prisma.eventReservation
        .findUnique({
          where: { idempotencyKey },
          include: {
            venue: { select: { name: true } },
            branch: { select: { currency: true } },
          },
        })
        .catch(() => null);
      if (existing?.guestId === user.id)
        return NextResponse.json({
          reservation: {
            id: existing.id,
            venueName: existing.venue.name,
            title: existing.title,
            status: existing.status,
            quotedPrice: existing.quotedPrice?.toString() ?? null,
            currency: existing.branch.currency,
          },
        });
      return NextResponse.json(
        { error: "This event request conflicts with an existing request." },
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
            "Availability changed while saving. Refresh the event details and try again.",
        },
        { status: 409 },
      );
    return NextResponse.json(
      { error: "The local database could not save this event inquiry." },
      { status: 503 },
    );
  }
}
