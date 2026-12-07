import { NextResponse } from "next/server";
import { z } from "zod";
import {
  accessibleBranchIds,
  canAccessBranch,
  canManageOperations,
  getCurrentUser,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const taskSchema = z.object({
  branchId: z.string().min(1).max(64),
  roomId: z.string().max(64).optional(),
  assignedToId: z.string().max(64).optional(),
  title: z.string().trim().min(2).max(140),
  description: z.string().trim().max(1500).optional(),
  priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).default("NORMAL"),
  dueAt: z
    .union([z.string().datetime({ offset: true }), z.literal("")])
    .optional(),
});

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

export async function GET() {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to view housekeeping tasks." },
      { status: 401 },
    );
  if (!canManageOperations(user.role) && user.role !== "HOUSEKEEPING")
    return NextResponse.json(
      { error: "You do not have permission to view housekeeping tasks." },
      { status: 403 },
    );
  const branchIds = accessibleBranchIds(user);
  const branchFilter = branchIds === null ? {} : { id: { in: branchIds } };
  const taskFilter = branchIds === null ? {} : { branchId: { in: branchIds } };
  try {
    const [tasks, branches, rooms, staff] = await Promise.all([
      prisma.housekeepingTask.findMany({
        where: taskFilter,
        orderBy: [{ status: "asc" }, { dueAt: "asc" }, { createdAt: "desc" }],
        take: 200,
        include: {
          branch: { select: { name: true } },
          room: {
            select: {
              roomNumber: true,
              name: true,
              status: true,
              category: { select: { name: true } },
            },
          },
          assignedTo: { select: { id: true, fullName: true, role: true } },
        },
      }),
      prisma.branch.findMany({
        where: { ...branchFilter, isActive: true },
        orderBy: { name: "asc" },
        select: { id: true, name: true },
      }),
      prisma.room.findMany({
        where: {
          ...(branchIds === null ? {} : { branchId: { in: branchIds } }),
          status: { not: "INACTIVE" },
        },
        orderBy: [{ branch: { name: "asc" } }, { roomNumber: "asc" }],
        select: {
          id: true,
          branchId: true,
          roomNumber: true,
          name: true,
          status: true,
          branch: { select: { name: true } },
          category: { select: { name: true } },
        },
      }),
      prisma.user.findMany({
        where: {
          status: "ACTIVE",
          role: { not: "CUSTOMER" },
          ...(branchIds === null
            ? {}
            : { staffAssignments: { some: { branchId: { in: branchIds } } } }),
        },
        orderBy: { fullName: "asc" },
        select: {
          id: true,
          fullName: true,
          role: true,
          staffAssignments: { select: { branchId: true } },
        },
      }),
    ]);
    return NextResponse.json({
      tasks,
      branches,
      rooms,
      staff: staff.map(({ id, fullName, role, staffAssignments }) => ({
        id,
        fullName,
        role,
        branchIds: staffAssignments.map((assignment) => assignment.branchId),
      })),
    });
  } catch {
    return NextResponse.json(
      { error: "The local database could not load housekeeping records." },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to create housekeeping tasks." },
      { status: 401 },
    );
  if (!canManageOperations(user.role) && user.role !== "HOUSEKEEPING")
    return NextResponse.json(
      { error: "You do not have permission to create housekeeping tasks." },
      { status: 403 },
    );
  const parsed = taskSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      {
        error: "Complete the task title, branch and valid scheduling details.",
      },
      { status: 400 },
    );
  if (!canAccessBranch(user, parsed.data.branchId))
    return NextResponse.json(
      { error: "This branch is outside your access." },
      { status: 403 },
    );
  const assignedToId = parsed.data.assignedToId || null;
  const roomId = parsed.data.roomId || null;
  if (
    assignedToId &&
    !(await isAssignedStaff(assignedToId, parsed.data.branchId))
  )
    return NextResponse.json(
      { error: "Choose an active staff member assigned to this branch." },
      { status: 400 },
    );

  try {
    const [branch, room] = await Promise.all([
      prisma.branch.findFirst({
        where: { id: parsed.data.branchId, isActive: true },
        select: { id: true },
      }),
      roomId
        ? prisma.room.findFirst({
            where: {
              id: roomId,
              branchId: parsed.data.branchId,
              status: { not: "INACTIVE" },
            },
            select: { id: true, status: true },
          })
        : Promise.resolve(null),
    ]);
    if (!branch)
      return NextResponse.json(
        { error: "Choose an active branch." },
        { status: 400 },
      );
    if (roomId && !room)
      return NextResponse.json(
        { error: "Choose a room in this branch." },
        { status: 400 },
      );
    const task = await prisma.$transaction(async (tx) => {
      const created = await tx.housekeepingTask.create({
        data: {
          branchId: branch.id,
          roomId: room?.id ?? null,
          assignedToId,
          title: parsed.data.title,
          description: parsed.data.description || null,
          priority: parsed.data.priority,
          dueAt: parsed.data.dueAt ? new Date(parsed.data.dueAt) : null,
        },
        select: { id: true, status: true, title: true },
      });
      if (room && ["AVAILABLE", "RESERVED"].includes(room.status))
        await tx.room.update({
          where: { id: room.id },
          data: { status: "CLEANING" },
        });
      return created;
    });
    return NextResponse.json({ task }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "The local database could not create this housekeeping task." },
      { status: 503 },
    );
  }
}
