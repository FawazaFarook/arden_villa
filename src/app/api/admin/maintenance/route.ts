import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  accessibleBranchIds,
  canAccessBranch,
  canManageOperations,
  getCurrentUser,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const moneySchema = z
  .union([z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/), z.literal("")])
  .optional();
const requestSchema = z.object({
  branchId: z.string().min(1).max(64),
  roomId: z.string().max(64).optional(),
  assignedToId: z.string().max(64).optional(),
  title: z.string().trim().min(2).max(140),
  description: z.string().trim().min(5).max(2000),
  priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).default("NORMAL"),
  maintenanceCost: moneySchema,
  repairDetails: z.string().trim().max(2000).optional(),
  imageUrl: z.union([z.string().url().max(2048), z.literal("")]).optional(),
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
      { error: "Sign in to view maintenance requests." },
      { status: 401 },
    );
  if (!canManageOperations(user.role) && user.role !== "HOUSEKEEPING")
    return NextResponse.json(
      { error: "You do not have permission to view maintenance requests." },
      { status: 403 },
    );
  const branchIds = accessibleBranchIds(user);
  const branchFilter = branchIds === null ? {} : { id: { in: branchIds } };
  const requestFilter =
    branchIds === null ? {} : { branchId: { in: branchIds } };
  try {
    const [requests, branches, rooms, staff] = await Promise.all([
      prisma.maintenanceRequest.findMany({
        where: requestFilter,
        orderBy: [
          { status: "asc" },
          { priority: "desc" },
          { reportedAt: "desc" },
        ],
        take: 200,
        include: {
          branch: { select: { name: true, currency: true } },
          room: {
            select: {
              id: true,
              roomNumber: true,
              name: true,
              status: true,
              category: { select: { name: true } },
            },
          },
          reportedBy: { select: { fullName: true } },
          assignedTo: { select: { id: true, fullName: true } },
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
      branches,
      rooms,
      staff: staff.map(({ id, fullName, role, staffAssignments }) => ({
        id,
        fullName,
        role,
        branchIds: staffAssignments.map((assignment) => assignment.branchId),
      })),
      requests: requests.map((item) => ({
        ...item,
        maintenanceCost: item.maintenanceCost?.toString() ?? "",
        imageUrl: item.imageUrl ?? "",
      })),
    });
  } catch {
    return NextResponse.json(
      { error: "The local database could not load maintenance records." },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to report maintenance issues." },
      { status: 401 },
    );
  if (!canManageOperations(user.role) && user.role !== "HOUSEKEEPING")
    return NextResponse.json(
      { error: "You do not have permission to report maintenance issues." },
      { status: 403 },
    );
  const parsed = requestSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return NextResponse.json(
      { error: "Complete the maintenance issue, branch and description." },
      { status: 400 },
    );
  if (!canAccessBranch(user, parsed.data.branchId))
    return NextResponse.json(
      { error: "This branch is outside your access." },
      { status: 403 },
    );
  const roomId = parsed.data.roomId || null;
  const assignedToId = parsed.data.assignedToId || null;
  if (
    assignedToId &&
    !(await isAssignedStaff(assignedToId, parsed.data.branchId))
  )
    return NextResponse.json(
      { error: "Choose an active staff member assigned to this branch." },
      { status: 400 },
    );
  const maintenanceCost = parsed.data.maintenanceCost
    ? new Prisma.Decimal(parsed.data.maintenanceCost)
    : null;
  if (maintenanceCost?.lt(0))
    return NextResponse.json(
      { error: "Maintenance cost cannot be negative." },
      { status: 400 },
    );

  try {
    const branch = await prisma.branch.findFirst({
      where: { id: parsed.data.branchId, isActive: true },
      select: { id: true },
    });
    if (!branch)
      return NextResponse.json(
        { error: "Choose an active branch." },
        { status: 400 },
      );
    if (
      roomId &&
      !(await prisma.room.findFirst({
        where: { id: roomId, branchId: branch.id, status: { not: "INACTIVE" } },
        select: { id: true },
      }))
    )
      return NextResponse.json(
        { error: "Choose a room in this branch." },
        { status: 400 },
      );
    const created = await prisma.$transaction(async (tx) => {
      const result = await tx.maintenanceRequest.create({
        data: {
          branchId: branch.id,
          roomId,
          reportedById: user.id,
          assignedToId,
          title: parsed.data.title,
          description: parsed.data.description,
          status: assignedToId ? "ASSIGNED" : "REPORTED",
          priority: parsed.data.priority,
          maintenanceCost,
          repairDetails: parsed.data.repairDetails || null,
          imageUrl: parsed.data.imageUrl || null,
        },
        select: { id: true, title: true, status: true },
      });
      if (roomId)
        await tx.room.update({
          where: { id: roomId },
          data: { status: "MAINTENANCE" },
        });
      return result;
    });
    return NextResponse.json({ request: created }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "The local database could not save this maintenance request." },
      { status: 503 },
    );
  }
}
