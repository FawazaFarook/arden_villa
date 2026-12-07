import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { canAccessBranch, canManageBranches, getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const updateSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120).optional(),
    phone: z.string().trim().max(40).nullable().optional(),
    role: z
      .enum(["ADMIN", "BRANCH_MANAGER", "RECEPTION", "HOUSEKEEPING", "FINANCE"])
      .optional(),
    status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
    branchId: z.string().min(1).max(64).optional(),
    title: z.string().trim().min(2).max(100).optional(),
    department: z
      .enum([
        "ADMINISTRATION",
        "RECEPTION",
        "RESERVATIONS",
        "HOUSEKEEPING",
        "MAINTENANCE",
        "FINANCE",
        "POOL_MANAGEMENT",
        "EVENT_MANAGEMENT",
      ])
      .optional(),
  })
  .refine((value) => Object.keys(value).length > 0);

export async function PATCH(
  request: Request,
  context: { params: Promise<{ staffId: string }> },
) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to update staff accounts." },
      { status: 401 },
    );
  if (!canManageBranches(user.role))
    return NextResponse.json(
      { error: "Only administrators can update staff accounts." },
      { status: 403 },
    );
  const { staffId } = await context.params;
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      { error: "Provide valid staff details." },
      { status: 400 },
    );
  if (
    staffId === user.id &&
    (parsed.data.status === "SUSPENDED" ||
      (parsed.data.role && !["ADMIN"].includes(parsed.data.role)))
  )
    return NextResponse.json(
      {
        error:
          "You cannot suspend yourself or remove your administrator access.",
      },
      { status: 409 },
    );
  if (parsed.data.role === "ADMIN" && user.role !== "SUPER_ADMIN")
    return NextResponse.json(
      {
        error: "Only a super administrator can assign the administrator role.",
      },
      { status: 403 },
    );

  try {
    const staff = await prisma.user.findFirst({
      where: { id: staffId, role: { not: "CUSTOMER" } },
      include: { staffAssignments: { select: { branchId: true } } },
    });
    if (!staff)
      return NextResponse.json(
        { error: "Staff account not found." },
        { status: 404 },
      );
    if (user.role !== "SUPER_ADMIN" && staff.role === "ADMIN")
      return NextResponse.json(
        {
          error: "Only a super administrator can edit administrator accounts.",
        },
        { status: 403 },
      );
    if (
      staffId !== user.id &&
      staff.staffAssignments.some(
        (assignment) => !canAccessBranch(user, assignment.branchId),
      )
    )
      return NextResponse.json(
        { error: "This staff account is outside your branch access." },
        { status: 403 },
      );
    if (parsed.data.branchId && !canAccessBranch(user, parsed.data.branchId))
      return NextResponse.json(
        { error: "This branch is outside your access." },
        { status: 403 },
      );
    if (
      parsed.data.branchId &&
      !(await prisma.branch.findFirst({
        where: { id: parsed.data.branchId, isActive: true },
        select: { id: true },
      }))
    )
      return NextResponse.json(
        { error: "Choose an active branch." },
        { status: 400 },
      );

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: staffId },
        data: {
          ...(parsed.data.fullName !== undefined
            ? { fullName: parsed.data.fullName }
            : {}),
          ...(parsed.data.phone !== undefined
            ? { phone: parsed.data.phone || null }
            : {}),
          ...(parsed.data.role ? { role: parsed.data.role } : {}),
          ...(parsed.data.status ? { status: parsed.data.status } : {}),
        },
      });
      if (parsed.data.branchId) {
        const existing = await tx.branchStaffAssignment.findUnique({
          where: {
            branchId_userId: {
              branchId: parsed.data.branchId,
              userId: staffId,
            },
          },
        });
        if (existing) {
          await tx.branchStaffAssignment.update({
            where: { id: existing.id },
            data: {
              ...(parsed.data.title !== undefined
                ? { title: parsed.data.title }
                : {}),
              ...(parsed.data.department
                ? { department: parsed.data.department }
                : {}),
            },
          });
        } else {
          await tx.branchStaffAssignment.create({
            data: {
              branchId: parsed.data.branchId,
              userId: staffId,
              title: parsed.data.title ?? "Staff member",
              department: parsed.data.department ?? null,
            },
          });
        }
      } else if (parsed.data.title !== undefined || parsed.data.department) {
        const assignment = await tx.branchStaffAssignment.findFirst({
          where: { userId: staffId },
          orderBy: { createdAt: "asc" },
        });
        if (assignment)
          await tx.branchStaffAssignment.update({
            where: { id: assignment.id },
            data: {
              ...(parsed.data.title !== undefined
                ? { title: parsed.data.title }
                : {}),
              ...(parsed.data.department
                ? { department: parsed.data.department }
                : {}),
            },
          });
      }
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    )
      return NextResponse.json(
        { error: "That staff member is already assigned to this branch." },
        { status: 409 },
      );
    return NextResponse.json(
      { error: "The local database could not update this staff account." },
      { status: 503 },
    );
  }
}
