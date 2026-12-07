import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to view your reviews." },
      { status: 401 },
    );
  if (user.role !== "CUSTOMER")
    return NextResponse.json(
      { error: "Only guest accounts have stay reviews." },
      { status: 403 },
    );
  try {
    const [reviews, eligibleReservations] = await Promise.all([
      prisma.review.findMany({
        where: { guestId: user.id },
        orderBy: { createdAt: "desc" },
        take: 100,
        include: {
          branch: { select: { name: true } },
          reservation: { select: { id: true, bookingReference: true } },
        },
      }),
      prisma.reservation.findMany({
        where: { guestId: user.id, status: "CHECKED_OUT", review: null },
        orderBy: { checkOut: "desc" },
        take: 30,
        select: {
          id: true,
          bookingReference: true,
          checkOut: true,
          branch: { select: { name: true } },
        },
      }),
    ]);
    return NextResponse.json({ reviews, eligibleReservations });
  } catch {
    return NextResponse.json(
      { error: "The local database could not load guest reviews." },
      { status: 503 },
    );
  }
}
