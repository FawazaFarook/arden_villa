import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  canAccessBranch,
  canManageOperations,
  getCurrentUser,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const money = z
  .union([z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/), z.literal("")])
  .optional();
const updateSchema = z
  .object({
    branchId: z.string().min(1).max(64).optional(),
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(1000).optional(),
    capacity: z.number().int().min(1).max(1000).optional(),
    hourlyRate: money,
    halfDayRate: money,
    fullDayRate: money,
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0);

export async function PATCH(
  request: Request,
  context: { params: Promise<{ venueId: string }> },
) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to update event venues." },
      { status: 401 },
    );
  if (!canManageOperations(user.role))
    return NextResponse.json(
      { error: "You do not have permission to update event venues." },
      { status: 403 },
    );
  const { venueId } = await context.params;
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      { error: "Enter valid event venue details." },
      { status: 400 },
    );

  try {
    const current = await prisma.eventVenue.findUnique({
      where: { id: venueId },
      select: { branchId: true },
    });
    if (!current)
      return NextResponse.json({ error: "Venue not found." }, { status: 404 });
    const branchId = parsed.data.branchId ?? current.branchId;
    if (
      !canAccessBranch(user, current.branchId) ||
      !canAccessBranch(user, branchId)
    )
      return NextResponse.json(
        { error: "This branch is outside your access." },
        { status: 403 },
      );
    if (
      parsed.data.branchId &&
      !(await prisma.branch.findFirst({
        where: { id: branchId, isActive: true },
        select: { id: true },
      }))
    )
      return NextResponse.json(
        { error: "Choose an active branch." },
        { status: 400 },
      );
    const rates = [
      parsed.data.hourlyRate,
      parsed.data.halfDayRate,
      parsed.data.fullDayRate,
    ].map((value) =>
      value === undefined
        ? undefined
        : value
          ? new Prisma.Decimal(value)
          : null,
    );
    if (rates.some((rate) => rate?.lt(0)))
      return NextResponse.json(
        { error: "Venue rates cannot be negative." },
        { status: 400 },
      );

    await prisma.eventVenue.update({
      where: { id: venueId },
      data: {
        ...(parsed.data.branchId ? { branchId } : {}),
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.description !== undefined
          ? { description: parsed.data.description || null }
          : {}),
        ...(parsed.data.capacity !== undefined
          ? { capacity: parsed.data.capacity }
          : {}),
        ...(rates[0] !== undefined ? { hourlyRate: rates[0] } : {}),
        ...(rates[1] !== undefined ? { halfDayRate: rates[1] } : {}),
        ...(rates[2] !== undefined ? { fullDayRate: rates[2] } : {}),
        ...(parsed.data.isActive !== undefined
          ? { isActive: parsed.data.isActive }
          : {}),
      },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    )
      return NextResponse.json(
        { error: "A venue with this name already exists at that branch." },
        { status: 409 },
      );
    return NextResponse.json(
      { error: "The local database could not update this venue." },
      { status: 503 },
    );
  }
}
