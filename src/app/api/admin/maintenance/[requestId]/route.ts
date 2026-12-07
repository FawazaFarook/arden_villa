import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  canAccessBranch,
  canManageOperations,
  getCurrentUser,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const updateSchema = z
  .object({
    assignedToId: z.union([z.string().max(64), z.null()]).optional(),
    status: z
      .enum([
        "REPORTED",
        "SCHEDULED",
        "ASSIGNED",
        "IN_PROGRESS",
        "WAITING_FOR_PARTS",
        "RESOLVED",
        "CANCELLED",
      ])
      .optional(),
    priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).optional(),
    maintenanceCost: z
      .union([
        z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/),
        z.literal(""),
        z.null(),
      ])
      .optional(),
    repairDetails: z.string().trim().max(2000).nullable().optional(),
    imageUrl: z
      .union([z.string().url().max(2048), z.literal(""), z.null()])
      .optional(),
  })
  .refine((value) => Object.keys(value).length > 0);

async function isAssignedStaff(userId: string, branchId: string) {
  const staff = await prisma.user.findFirst({
    where: { id: userId, status: "ACTIVE", role: { not: "CUSTOMER" } },
    select: {
      role: true,
      staffAssignments: { where: { branchId }, select: { id: true } },
    },
  });
  return Boolean(
    staff &&
    (["ADMIN", "SUPER_ADMIN"].includes(staff.role) ||
      staff.staffAssignments.length),
  );
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ requestId: string }> },
) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to update maintenance requests." },
      { status: 401 },
    );
  if (!canManageOperations(user.role) && user.role !== "HOUSEKEEPING")
    return NextResponse.json(
      { error: "You do not have permission to update maintenance requests." },
      { status: 403 },
    );
  const { requestId } = await context.params;
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      { error: "Provide valid maintenance updates." },
      { status: 400 },
    );

  try {
    const current = await prisma.maintenanceRequest.findUnique({
      where: { id: requestId },
      select: { branchId: true, roomId: true, status: true },
    });
    if (!current)
      return NextResponse.json(
        { error: "Maintenance request not found." },
        { status: 404 },
      );
    if (!canAccessBranch(user, current.branchId))
      return NextResponse.json(
        { error: "This request is outside your branch access." },
        { status: 403 },
      );
    if (
      parsed.data.assignedToId &&
      !(await isAssignedStaff(parsed.data.assignedToId, current.branchId))
    )
      return NextResponse.json(
        { error: "Choose an active staff member assigned to this branch." },
        { status: 400 },
      );
    const allowed: Record<string, string[]> = {
      REPORTED: ["ASSIGNED", "IN_PROGRESS", "CANCELLED"],
      SCHEDULED: ["ASSIGNED", "IN_PROGRESS", "CANCELLED"],
      ASSIGNED: ["IN_PROGRESS", "WAITING_FOR_PARTS", "CANCELLED"],
      IN_PROGRESS: ["WAITING_FOR_PARTS", "RESOLVED", "CANCELLED"],
      WAITING_FOR_PARTS: ["IN_PROGRESS", "RESOLVED", "CANCELLED"],
    };
    if (
      parsed.data.status &&
      parsed.data.status !== current.status &&
      !allowed[current.status]?.includes(parsed.data.status)
    )
      return NextResponse.json(
        { error: "That maintenance status change is not allowed." },
        { status: 409 },
      );
    const maintenanceCost =
      parsed.data.maintenanceCost === undefined
        ? undefined
        : parsed.data.maintenanceCost
          ? new Prisma.Decimal(parsed.data.maintenanceCost)
          : null;
    if (maintenanceCost?.lt(0))
      return NextResponse.json(
        { error: "Maintenance cost cannot be negative." },
        { status: 400 },
      );
    const nextStatus = parsed.data.status ?? current.status;

    await prisma.$transaction(async (tx) => {
      await tx.maintenanceRequest.update({
        where: { id: requestId },
        data: {
          ...(parsed.data.status ? { status: parsed.data.status } : {}),
          ...(parsed.data.assignedToId !== undefined
            ? { assignedToId: parsed.data.assignedToId || null }
            : {}),
          ...(parsed.data.priority ? { priority: parsed.data.priority } : {}),
          ...(maintenanceCost !== undefined ? { maintenanceCost } : {}),
          ...(parsed.data.repairDetails !== undefined
            ? { repairDetails: parsed.data.repairDetails || null }
            : {}),
          ...(parsed.data.imageUrl !== undefined
            ? { imageUrl: parsed.data.imageUrl || null }
            : {}),
          ...(parsed.data.status === "RESOLVED"
            ? { resolvedAt: new Date() }
            : parsed.data.status === "CANCELLED"
              ? { resolvedAt: null }
              : {}),
        },
      });
      if (current.roomId && ["RESOLVED", "CANCELLED"].includes(nextStatus)) {
        const [openMaintenance, openHousekeeping] = await Promise.all([
          tx.maintenanceRequest.count({
            where: {
              id: { not: requestId },
              roomId: current.roomId,
              status: { notIn: ["RESOLVED", "CANCELLED"] },
            },
          }),
          tx.housekeepingTask.count({
            where: {
              roomId: current.roomId,
              status: { notIn: ["COMPLETE", "SKIPPED"] },
            },
          }),
        ]);
        if (!openMaintenance)
          await tx.room.update({
            where: { id: current.roomId },
            data: { status: openHousekeeping ? "CLEANING" : "AVAILABLE" },
          });
      }
    });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      {
        error: "The local database could not update this maintenance request.",
      },
      { status: 503 },
    );
  }
}
