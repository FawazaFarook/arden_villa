import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import {
  accessibleBranchIds,
  canManageOperations,
  getCurrentUser,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const statusSchema = z.enum([
  "PENDING",
  "CONFIRMED",
  "CHECKED_IN",
  "CHECKED_OUT",
  "CANCELLED",
  "NO_SHOW",
]);
const updateSchema = z.object({
  status: statusSchema,
  staffNotes: z.string().trim().max(2000).optional(),
});
const transitions: Record<z.infer<typeof statusSchema>, string[]> = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["CHECKED_IN", "CANCELLED", "NO_SHOW"],
  CHECKED_IN: ["CHECKED_OUT"],
  CHECKED_OUT: [],
  CANCELLED: [],
  NO_SHOW: [],
};

export async function PATCH(
  request: Request,
  context: { params: Promise<{ reservationId: string }> },
) {
  try {
    const user = await getCurrentUser();
    if (!user)
      return NextResponse.json(
        { error: "Sign in to update reservations." },
        { status: 401 },
      );
    if (!canManageOperations(user.role))
      return NextResponse.json(
        { error: "You do not have permission to update reservations." },
        { status: 403 },
      );

    const parsed = updateSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success)
      return NextResponse.json(
        { error: "Choose a valid next status." },
        { status: 400 },
      );
    const { reservationId } = await context.params;
    const branchIds = accessibleBranchIds(user);

    const reservation = await prisma.$transaction(
      async (tx) => {
        const current = await tx.reservation.findFirst({
          where: {
            id: reservationId,
            ...(branchIds === null ? {} : { branchId: { in: branchIds } }),
          },
          include: { rooms: { select: { roomId: true } } },
        });
        if (!current) throw new Error("RESERVATION_NOT_FOUND");
        if (!transitions[current.status].includes(parsed.data.status))
          throw new Error("INVALID_STATUS_TRANSITION");

        const roomIds = current.rooms.map(({ roomId }) => roomId);
        if (parsed.data.status === "CHECKED_IN") {
          const readyRooms = await tx.room.count({
            where: {
              id: { in: roomIds },
              status: { in: ["AVAILABLE", "RESERVED"] },
            },
          });
          if (!roomIds.length || readyRooms !== roomIds.length)
            throw new Error("ROOM_NOT_READY");
        }

        const updated = await tx.reservation.updateMany({
          where: { id: current.id, status: current.status },
          data: {
            status: parsed.data.status,
            ...(parsed.data.staffNotes !== undefined
              ? { staffNotes: parsed.data.staffNotes || null }
              : {}),
          },
        });
        if (updated.count !== 1) throw new Error("RESERVATION_CHANGED");

        await tx.reservationStatusHistory.create({
          data: {
            reservationId: current.id,
            fromStatus: current.status,
            toStatus: parsed.data.status,
            changedById: user.id,
            note: parsed.data.staffNotes || null,
          },
        });
        if (parsed.data.status === "CANCELLED") {
          await tx.cancellationRequest.updateMany({
            where: { reservationId: current.id, resolvedAt: null },
            data: {
              resolvedAt: new Date(),
              resolution: "Reservation cancelled by staff.",
            },
          });
        }

        if (parsed.data.status === "CHECKED_IN") {
          await tx.room.updateMany({
            where: { id: { in: roomIds } },
            data: { status: "OCCUPIED" },
          });
        } else if (parsed.data.status === "CHECKED_OUT") {
          await tx.room.updateMany({
            where: {
              id: { in: roomIds },
              status: { in: ["OCCUPIED", "RESERVED"] },
            },
            data: { status: "CLEANING" },
          });
          if (roomIds.length)
            await tx.housekeepingTask.createMany({
              data: roomIds.map((roomId) => ({
                branchId: current.branchId,
                roomId,
                title: `Turnover · ${current.bookingReference}`,
                description:
                  parsed.data.staffNotes ||
                  "Created automatically after guest check-out.",
                priority: "NORMAL",
              })),
            });
        } else if (
          parsed.data.status === "CANCELLED" ||
          parsed.data.status === "NO_SHOW"
        ) {
          await tx.room.updateMany({
            where: {
              id: { in: roomIds },
              status: { in: ["OCCUPIED", "RESERVED"] },
            },
            data: { status: "AVAILABLE" },
          });
        }

        return tx.reservation.findUniqueOrThrow({
          where: { id: current.id },
          select: { id: true, bookingReference: true, status: true },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    return NextResponse.json({ reservation });
  } catch (error) {
    if (error instanceof Error && error.message === "RESERVATION_NOT_FOUND")
      return NextResponse.json(
        { error: "Reservation not found in your branch access." },
        { status: 404 },
      );
    if (error instanceof Error && error.message === "INVALID_STATUS_TRANSITION")
      return NextResponse.json(
        { error: "That status change is not allowed." },
        { status: 409 },
      );
    if (error instanceof Error && error.message === "ROOM_NOT_READY")
      return NextResponse.json(
        { error: "One or more rooms are not ready for check-in." },
        { status: 409 },
      );
    if (error instanceof Error && error.message === "RESERVATION_CHANGED")
      return NextResponse.json(
        {
          error:
            "This reservation changed while you were updating it. Refresh and try again.",
        },
        { status: 409 },
      );
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2034"
    )
      return NextResponse.json(
        {
          error:
            "A concurrent reservation update occurred. Refresh and try again.",
        },
        { status: 409 },
      );
    return NextResponse.json(
      {
        error:
          "The reservation could not be updated. Check the local database and try again.",
      },
      { status: 503 },
    );
  }
}
