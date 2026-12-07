import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const cancellationSchema = z.object({
  reason: z.string().trim().min(5).max(500),
});

function todayInColombo() {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
  }).format(new Date());
  return new Date(`${today}T00:00:00.000Z`);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ reservationId: string }> },
) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to request a cancellation." },
      { status: 401 },
    );
  if (user.role !== "CUSTOMER")
    return NextResponse.json(
      { error: "This account cannot request a guest cancellation." },
      { status: 403 },
    );

  const { reservationId } = await context.params;
  const parsed = cancellationSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return NextResponse.json(
      { error: "Add a short reason for your request." },
      { status: 400 },
    );

  try {
    const reservation = await prisma.reservation.findFirst({
      where: { id: reservationId, guestId: user.id },
      select: {
        id: true,
        status: true,
        checkIn: true,
        cancellation: { select: { id: true, reason: true, requestedAt: true } },
      },
    });
    if (!reservation)
      return NextResponse.json(
        { error: "Reservation not found." },
        { status: 404 },
      );
    if (reservation.cancellation)
      return NextResponse.json({ cancellation: reservation.cancellation });
    if (
      !["PENDING", "CONFIRMED"].includes(reservation.status) ||
      reservation.checkIn <= todayInColombo()
    ) {
      return NextResponse.json(
        {
          error:
            "This stay is no longer eligible for a cancellation request. Contact the property team for help.",
        },
        { status: 409 },
      );
    }

    const cancellation = await prisma.cancellationRequest.create({
      data: { reservationId: reservation.id, reason: parsed.data.reason },
      select: { id: true, reason: true, requestedAt: true },
    });
    return NextResponse.json({ cancellation }, { status: 201 });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const cancellation = await prisma.cancellationRequest
        .findUnique({
          where: { reservationId },
          select: { id: true, reason: true, requestedAt: true },
        })
        .catch(() => null);
      if (cancellation) return NextResponse.json({ cancellation });
    }
    return NextResponse.json(
      { error: "The local database could not save your request." },
      { status: 503 },
    );
  }
}
