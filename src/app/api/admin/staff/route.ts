import { hash } from "bcryptjs";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  accessibleBranchIds,
  canAccessBranch,
  canManageBranches,
  canManageOperations,
  getCurrentUser,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const departmentSchema = z.enum([
  "ADMINISTRATION",
  "RECEPTION",
  "RESERVATIONS",
  "HOUSEKEEPING",
  "MAINTENANCE",
  "FINANCE",
  "POOL_MANAGEMENT",
  "EVENT_MANAGEMENT",
]);
const roleSchema = z.enum([
  "ADMIN",
  "BRANCH_MANAGER",
  "RECEPTION",
  "HOUSEKEEPING",
  "FINANCE",
]);
const createSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z
    .string()
    .trim()
    .email()
    .max(254)
    .transform((value) => value.toLowerCase()),
  phone: z.string().trim().max(40).optional(),
  password: z.string().min(12).max(128).regex(/[a-z]/i).regex(/[0-9]/),
  role: roleSchema,
  branchId: z.string().min(1).max(64),
  title: z.string().trim().min(2).max(100),
  department: departmentSchema,
});

export async function GET() {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to view staff records." },
      { status: 401 },
    );
  if (!canManageOperations(user.role))
    return NextResponse.json(
      { error: "You do not have permission to view staff records." },
      { status: 403 },
    );
  const branchIds = accessibleBranchIds(user);
  const assignmentScope =
    branchIds === null ? {} : { branchId: { in: branchIds } };
  const branchScope = branchIds === null ? {} : { id: { in: branchIds } };

  try {
    const [users, branches] = await Promise.all([
      prisma.user.findMany({
        where: {
          role: { not: "CUSTOMER" },
          ...(branchIds === null
            ? {}
            : { staffAssignments: { some: assignmentScope } }),
        },
        orderBy: [{ role: "asc" }, { fullName: "asc" }],
        include: {
          staffAssignments: {
            where: assignmentScope,
            include: { branch: { select: { id: true, name: true } } },
          },
        },
      }),
      prisma.branch.findMany({
        where: { ...branchScope, isActive: true },
        orderBy: { name: "asc" },
        select: { id: true, name: true },
      }),
    ]);
    return NextResponse.json({
      branches,
      staff: users.map((staff) => ({
        id: staff.id,
        fullName: staff.fullName,
        email: staff.email,
        phone: staff.phone,
        role: staff.role,
        status: staff.status,
        assignments: staff.staffAssignments.map((assignment) => ({
          id: assignment.id,
          branchId: assignment.branchId,
          branchName: assignment.branch.name,
          title: assignment.title,
          department: assignment.department,
        })),
        createdAt: staff.createdAt.toISOString(),
      })),
    });
  } catch {
    return NextResponse.json(
      { error: "The local database could not load staff records." },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to create staff accounts." },
      { status: 401 },
    );
  if (!canManageBranches(user.role))
    return NextResponse.json(
      { error: "Only administrators can create staff accounts." },
      { status: 403 },
    );
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      {
        error:
          "Complete every staff field and provide a 12-character password with a letter and number.",
      },
      { status: 400 },
    );
  if (parsed.data.role === "ADMIN" && user.role !== "SUPER_ADMIN")
    return NextResponse.json(
      { error: "Only a super administrator can create another administrator." },
      { status: 403 },
    );
  if (!canAccessBranch(user, parsed.data.branchId))
    return NextResponse.json(
      { error: "This branch is outside your access." },
      { status: 403 },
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
    const passwordHash = await hash(parsed.data.password, 12);
    const staff = await prisma.user.create({
      data: {
        fullName: parsed.data.fullName,
        email: parsed.data.email,
        phone: parsed.data.phone || null,
        passwordHash,
        role: parsed.data.role,
        status: "ACTIVE",
        staffAssignments: {
          create: {
            branchId: branch.id,
            title: parsed.data.title,
            department: parsed.data.department,
          },
        },
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        status: true,
      },
    });
    return NextResponse.json({ staff }, { status: 201 });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    )
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 },
      );
    return NextResponse.json(
      { error: "The local database could not create this staff account." },
      { status: 503 },
    );
  }
}
