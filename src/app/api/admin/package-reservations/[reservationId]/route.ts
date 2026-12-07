import { NextResponse } from "next/server";
import { z } from "zod";
import {
  canAccessBranch,
  canManageOperations,
  getCurrentUser,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const updateSchema = z.object({
  status: z.enum(["CONFIRMED", "CANCELLED", "COMPLETED"]),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ reservationId: string }> },
) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to update package bookings." },
      { status: 401 },
    );
  if (!canManageOperations(user.role))
    return NextResponse.json(
      { error: "You do not have permission to update package bookings." },
      { status: 403 },
    );
  const { reservationId } = await context.params;
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      { error: "Choose a valid package booking status." },
      { status: 400 },
    );

  try {
    const reservation = await prisma.packageReservation.findUnique({
      where: { id: reservationId },
      select: { branchId: true, status: true },
    });
    if (!reservation)
      return NextResponse.json(
        { error: "Package booking not found." },
        { status: 404 },
      );
    if (!canAccessBranch(user, reservation.branchId))
      return NextResponse.json(
        { error: "This booking is outside your branch access." },
        { status: 403 },
      );
    const allowed: Record<string, string[]> = {
      PENDING: ["CONFIRMED", "CANCELLED"],
      CONFIRMED: ["CANCELLED", "COMPLETED"],
    };
    if (!allowed[reservation.status]?.includes(parsed.data.status))
      return NextResponse.json(
        { error: "This package booking cannot move to that status." },
        { status: 409 },
      );
    await prisma.packageReservation.update({
      where: { id: reservationId },
      data: { status: parsed.data.status },
    });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: "The local database could not update this booking." },
      { status: 503 },
    );
  }
}
