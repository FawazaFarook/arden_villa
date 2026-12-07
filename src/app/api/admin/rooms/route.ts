import { NextResponse } from "next/server";
import { z } from "zod";
import {
  canAccessBranch,
  canManageOperations,
  getCurrentUser,
  isStaffRole,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const createRoomSchema = z.object({
  branchId: z.string().min(1).max(64),
  roomNumber: z.string().trim().min(1).max(30),
  name: z.string().trim().max(120).optional().default(""),
  categoryName: z.string().trim().min(2).max(80),
  baseRate: z.coerce.number().finite().min(0).max(10_000_000),
  maxOccupancy: z.coerce.number().int().min(1).max(20),
});

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user)
      return NextResponse.json(
        { error: "Sign in to view rooms." },
        { status: 401 },
      );
    if (!isStaffRole(user.role))
      return NextResponse.json(
        { error: "Staff access is required." },
        { status: 403 },
      );
    const branchIds =
      user.role === "SUPER_ADMIN" || user.role === "ADMIN"
        ? null
        : user.staffAssignments.map(({ branchId }) => branchId);
    const rooms = await prisma.room.findMany({
      where: branchIds === null ? {} : { branchId: { in: branchIds } },
      orderBy: [{ branch: { name: "asc" } }, { roomNumber: "asc" }],
      select: {
        id: true,
        branchId: true,
        roomNumber: true,
        name: true,
        floor: true,
        status: true,
        maxOccupancy: true,
        category: {
          select: {
            name: true,
            baseRate: true,
            maxOccupancy: true,
            bedConfiguration: true,
          },
        },
        branch: { select: { name: true, currency: true } },
      },
    });
    return NextResponse.json({
      rooms: rooms.map((room) => ({
        ...room,
        category: {
          ...room.category,
          baseRate: room.category.baseRate.toString(),
        },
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

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user)
      return NextResponse.json(
        { error: "Sign in to add rooms." },
        { status: 401 },
      );
    if (!canManageOperations(user.role))
      return NextResponse.json(
        { error: "You do not have permission to add rooms." },
        { status: 403 },
      );
    const parsed = createRoomSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success)
      return NextResponse.json(
        { error: "Check the room, category, rate, and occupancy fields." },
        { status: 400 },
      );
    if (!canAccessBranch(user, parsed.data.branchId))
      return NextResponse.json(
        { error: "This branch is outside your access." },
        { status: 403 },
      );

    const room = await prisma.$transaction(async (tx) => {
      const branch = await tx.branch.findFirst({
        where: { id: parsed.data.branchId, isActive: true },
        select: { id: true },
      });
      if (!branch) throw new Error("BRANCH_NOT_FOUND");
      const category = await tx.roomCategory.upsert({
        where: {
          branchId_name: {
            branchId: branch.id,
            name: parsed.data.categoryName,
          },
        },
        update: {
          baseRate: parsed.data.baseRate,
          maxOccupancy: parsed.data.maxOccupancy,
          isActive: true,
        },
        create: {
          branchId: branch.id,
          name: parsed.data.categoryName,
          baseRate: parsed.data.baseRate,
          maxOccupancy: parsed.data.maxOccupancy,
        },
      });
      return tx.room.create({
        data: {
          branchId: branch.id,
          categoryId: category.id,
          roomNumber: parsed.data.roomNumber,
          name: parsed.data.name || null,
          maxOccupancy: parsed.data.maxOccupancy,
        },
        select: { id: true, roomNumber: true, name: true, status: true },
      });
    });
    return NextResponse.json({ room }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "BRANCH_NOT_FOUND")
      return NextResponse.json(
        { error: "Choose an active branch." },
        { status: 404 },
      );
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    )
      return NextResponse.json(
        { error: "That room number is already used at this branch." },
        { status: 409 },
      );
    return NextResponse.json(
      {
        error:
          "The room could not be saved. Check the local database and try again.",
      },
      { status: 503 },
    );
  }
}
