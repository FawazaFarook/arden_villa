import { NextResponse } from "next/server";
import { z } from "zod";
import { accessibleBranchIds, getCurrentUser, isStaffRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const reservationStatuses = [
  "PENDING",
  "CONFIRMED",
  "CHECKED_IN",
  "CHECKED_OUT",
  "CANCELLED",
  "NO_SHOW",
] as const;

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user)
      return NextResponse.json(
        { error: "Sign in to view reservations." },
        { status: 401 },
      );
    if (!isStaffRole(user.role))
      return NextResponse.json(
        { error: "Staff access is required." },
        { status: 403 },
      );

    const url = new URL(request.url);
    const status = url.searchParams.get("status");
    if (
      status &&
      !reservationStatuses.includes(
        status as (typeof reservationStatuses)[number],
      )
    ) {
      return NextResponse.json(
        { error: "Choose a valid reservation status." },
        { status: 400 },
      );
    }

    const branchIds = accessibleBranchIds(user);
    const reservations = await prisma.reservation.findMany({
      where: {
        ...(branchIds === null ? {} : { branchId: { in: branchIds } }),
        ...(status
          ? { status: status as (typeof reservationStatuses)[number] }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        bookingReference: true,
        status: true,
        checkIn: true,
        checkOut: true,
        adults: true,
        children: true,
        totalAmount: true,
        currency: true,
        createdAt: true,
        guestNotes: true,
        staffNotes: true,
        cancellation: { select: { reason: true, requestedAt: true } },
        guest: { select: { fullName: true, email: true, phone: true } },
        branch: { select: { name: true } },
        rooms: {
          select: {
            room: {
              select: {
                roomNumber: true,
                name: true,
                category: { select: { name: true } },
              },
            },
          },
        },
      },
    });

    return NextResponse.json({
      reservations: reservations.map((reservation) => ({
        ...reservation,
        checkIn: reservation.checkIn.toISOString().slice(0, 10),
        checkOut: reservation.checkOut.toISOString().slice(0, 10),
        totalAmount: reservation.totalAmount.toString(),
        createdAt: reservation.createdAt.toISOString(),
      })),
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
