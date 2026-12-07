import { NextResponse } from "next/server";
import { z } from "zod";
import { canManageBranches, getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const branchUpdateSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .max(80)
      .optional(),
    addressLine1: z.string().trim().min(3).max(200).optional(),
    addressLine2: z.string().trim().max(200).nullable().optional(),
    city: z.string().trim().min(2).max(100).optional(),
    district: z.string().trim().max(100).nullable().optional(),
    phone: z.string().trim().max(40).nullable().optional(),
    email: z
      .union([z.string().trim().email().max(254), z.literal(""), z.null()])
      .optional(),
    timezone: z.string().trim().min(3).max(80).optional(),
    currency: z
      .string()
      .trim()
      .length(3)
      .transform((value) => value.toUpperCase())
      .optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0);

type RouteContext = { params: Promise<{ branchId: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const user = await getCurrentUser();
    if (!user || !canManageBranches(user.role))
      return NextResponse.json(
        { error: "Not authorized." },
        { status: user ? 403 : 401 },
      );

    const { branchId } = await context.params;
    const parsed = branchUpdateSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success)
      return NextResponse.json(
        { error: "Provide at least one valid branch field." },
        { status: 400 },
      );
    const data = {
      ...parsed.data,
      ...(parsed.data.email === "" ? { email: null } : {}),
    };
    const branch = await prisma.branch.update({
      where: { id: branchId },
      data,
      include: {
        _count: { select: { rooms: true, reservations: true, staff: true } },
      },
    });
    return NextResponse.json({ branch });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "A branch with that slug already exists." },
        { status: 409 },
      );
    }
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2025"
    ) {
      return NextResponse.json({ error: "Branch not found." }, { status: 404 });
    }
    return NextResponse.json(
      {
        error:
          "The local database is unavailable. Check DATABASE_URL and start PostgreSQL.",
      },
      { status: 503 },
    );
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const user = await getCurrentUser();
    if (!user || !canManageBranches(user.role))
      return NextResponse.json(
        { error: "Not authorized." },
        { status: user ? 403 : 401 },
      );

    const { branchId } = await context.params;
    const branch = await prisma.branch.update({
      where: { id: branchId },
      data: { isActive: false },
      select: { id: true, name: true, isActive: true },
    });
    return NextResponse.json({ branch });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2025"
    ) {
      return NextResponse.json({ error: "Branch not found." }, { status: 404 });
    }
    return NextResponse.json(
      {
        error:
          "The local database is unavailable. Check DATABASE_URL and start PostgreSQL.",
      },
      { status: 503 },
    );
  }
}
