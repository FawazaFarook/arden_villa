import { NextResponse } from "next/server";
import { z } from "zod";
import {
  accessibleBranchIds,
  canManageOperations,
  getCurrentUser,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const roomStatusSchema = z.enum([
  "AVAILABLE",
  "CLEANING",
  "MAINTENANCE",
  "INACTIVE",
]);

export async function PATCH(
  request: Request,
  context: { params: Promise<{ roomId: string }> },
) {
  try {
    const user = await getCurrentUser();
    if (!user)
      return NextResponse.json(
        { error: "Sign in to update rooms." },
        { status: 401 },
      );
    if (!canManageOperations(user.role))
      return NextResponse.json(
        { error: "You do not have permission to update rooms." },
        { status: 403 },
      );
    const parsed = z
      .object({ status: roomStatusSchema })
      .safeParse(await request.json().catch(() => null));
    if (!parsed.success)
      return NextResponse.json(
        { error: "Choose a valid room status." },
        { status: 400 },
      );

    const { roomId } = await context.params;
    const branchIds = accessibleBranchIds(user);
    const room = await prisma.room.findFirst({
      where: {
        id: roomId,
        ...(branchIds === null ? {} : { branchId: { in: branchIds } }),
      },
      select: { id: true, status: true },
    });
    if (!room)
      return NextResponse.json(
        { error: "Room not found in your branch access." },
        { status: 404 },
      );
    if (room.status === "OCCUPIED") {
      const activeStay = await prisma.reservationRoom.findFirst({
        where: { roomId, reservation: { is: { status: "CHECKED_IN" } } },
        select: { id: true },
      });
      if (activeStay)
        return NextResponse.json(
          { error: "Check out the active stay before changing this room." },
          { status: 409 },
        );
    }
    if (parsed.data.status === "AVAILABLE") {
      const [openMaintenance, openHousekeeping] = await Promise.all([
        prisma.maintenanceRequest.findFirst({
          where: { roomId, status: { notIn: ["RESOLVED", "CANCELLED"] } },
          select: { id: true },
        }),
        prisma.housekeepingTask.findFirst({
          where: { roomId, status: { notIn: ["COMPLETE", "SKIPPED"] } },
          select: { id: true },
        }),
      ]);
      if (openMaintenance)
        return NextResponse.json(
          {
            error:
              "Resolve open maintenance requests before making this room available.",
          },
          { status: 409 },
        );
      if (openHousekeeping)
        return NextResponse.json(
          {
            error:
              "Complete or skip the housekeeping task before making this room available.",
          },
          { status: 409 },
        );
    }

    const updated = await prisma.room.update({
      where: { id: roomId },
      data: { status: parsed.data.status },
      select: { id: true, status: true, roomNumber: true },
    });
    return NextResponse.json({ room: updated });
  } catch {
    return NextResponse.json(
      {
        error:
          "The room could not be updated. Check the local database and try again.",
      },
      { status: 503 },
    );
  }
}
