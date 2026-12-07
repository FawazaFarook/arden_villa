import { NextResponse } from "next/server";
import { z } from "zod";
import {
  accessibleBranchIds,
  canAccessBranch,
  canManageOperations,
  getCurrentUser,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const updateSchema = z
  .object({
    status: z
      .enum(["QUEUED", "IN_PROGRESS", "INSPECTED", "COMPLETE", "SKIPPED"])
      .optional(),
    assignedToId: z.union([z.string().max(64), z.null()]).optional(),
    title: z.string().trim().min(2).max(140).optional(),
    description: z.string().trim().max(1500).nullable().optional(),
    priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).optional(),
    dueAt: z
      .union([z.string().datetime({ offset: true }), z.literal(""), z.null()])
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
  context: { params: Promise<{ taskId: string }> },
) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to update housekeeping tasks." },
      { status: 401 },
    );
  if (!canManageOperations(user.role) && user.role !== "HOUSEKEEPING")
    return NextResponse.json(
      { error: "You do not have permission to update housekeeping tasks." },
      { status: 403 },
    );
  const { taskId } = await context.params;
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      { error: "Provide valid task updates." },
      { status: 400 },
    );

  try {
    const task = await prisma.housekeepingTask.findUnique({
      where: { id: taskId },
      select: { branchId: true, roomId: true, status: true },
    });
    if (!task)
      return NextResponse.json(
        { error: "Housekeeping task not found." },
        { status: 404 },
      );
    if (!canAccessBranch(user, task.branchId))
      return NextResponse.json(
        { error: "This task is outside your branch access." },
        { status: 403 },
      );
    if (
      parsed.data.assignedToId &&
      !(await isAssignedStaff(parsed.data.assignedToId, task.branchId))
    )
      return NextResponse.json(
        { error: "Choose an active staff member assigned to this branch." },
        { status: 400 },
      );
    const allowed: Record<string, string[]> = {
      QUEUED: ["IN_PROGRESS", "SKIPPED"],
      IN_PROGRESS: ["INSPECTED", "SKIPPED"],
      INSPECTED: ["COMPLETE", "IN_PROGRESS", "SKIPPED"],
    };
    if (
      parsed.data.status &&
      parsed.data.status !== task.status &&
      !allowed[task.status]?.includes(parsed.data.status)
    )
      return NextResponse.json(
        { error: "That housekeeping status change is not allowed." },
        { status: 409 },
      );

    await prisma.$transaction(async (tx) => {
      const nextStatus = parsed.data.status ?? task.status;
      await tx.housekeepingTask.update({
        where: { id: taskId },
        data: {
          ...(parsed.data.status ? { status: parsed.data.status } : {}),
          ...(parsed.data.assignedToId !== undefined
            ? { assignedToId: parsed.data.assignedToId || null }
            : {}),
          ...(parsed.data.title !== undefined
            ? { title: parsed.data.title }
            : {}),
          ...(parsed.data.description !== undefined
            ? { description: parsed.data.description || null }
            : {}),
          ...(parsed.data.priority ? { priority: parsed.data.priority } : {}),
          ...(parsed.data.dueAt !== undefined
            ? { dueAt: parsed.data.dueAt ? new Date(parsed.data.dueAt) : null }
            : {}),
          ...(parsed.data.status === "IN_PROGRESS" &&
          !["IN_PROGRESS", "INSPECTED"].includes(task.status)
            ? { startedAt: new Date() }
            : {}),
          ...(parsed.data.status === "INSPECTED"
            ? { inspectedAt: new Date() }
            : {}),
          ...(parsed.data.status === "COMPLETE"
            ? { completedAt: new Date() }
            : {}),
        },
      });
      if (task.roomId && nextStatus === "COMPLETE") {
        const [otherTasks, openMaintenance] = await Promise.all([
          tx.housekeepingTask.count({
            where: {
              roomId: task.roomId,
              id: { not: taskId },
              status: { notIn: ["COMPLETE", "SKIPPED"] },
            },
          }),
          tx.maintenanceRequest.count({
            where: {
              roomId: task.roomId,
              status: { notIn: ["RESOLVED", "CANCELLED"] },
            },
          }),
        ]);
        if (!otherTasks)
          await tx.room.update({
            where: { id: task.roomId },
            data: { status: openMaintenance ? "MAINTENANCE" : "AVAILABLE" },
          });
      }
    });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: "The local database could not update this housekeeping task." },
      { status: 503 },
    );
  }
}
