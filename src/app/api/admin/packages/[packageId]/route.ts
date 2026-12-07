import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  canAccessBranch,
  canManageOperations,
  getCurrentUser,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const moneySchema = z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/);
const dateSchema = z
  .union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal("")])
  .optional();
const updateSchema = z
  .object({
    branchId: z.string().min(1).max(64).optional(),
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(1000).optional(),
    packageType: z.enum(["POOL", "DAY_OUT", "SPECIAL_EVENT"]).optional(),
    adultPrice: moneySchema.optional(),
    childPrice: moneySchema.optional(),
    capacity: z.number().int().min(1).max(500).optional(),
    operatingHours: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/)
      .optional(),
    imageUrl: z.union([z.string().url().max(2048), z.literal("")]).optional(),
    startsAt: dateSchema,
    endsAt: dateSchema,
    inclusions: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0);

function dateValue(value?: string) {
  if (!value) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
    ? null
    : date;
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ packageId: string }> },
) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to update package details." },
      { status: 401 },
    );
  if (!canManageOperations(user.role))
    return NextResponse.json(
      { error: "You do not have permission to update packages." },
      { status: 403 },
    );
  const { packageId } = await context.params;
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      { error: "Enter valid package details." },
      { status: 400 },
    );

  try {
    const current = await prisma.package.findUnique({
      where: { id: packageId },
      select: { branchId: true, startsAt: true, endsAt: true },
    });
    if (!current)
      return NextResponse.json(
        { error: "Package not found." },
        { status: 404 },
      );
    const branchId = parsed.data.branchId ?? current.branchId;
    if (
      !canAccessBranch(user, current.branchId) ||
      !canAccessBranch(user, branchId)
    )
      return NextResponse.json(
        { error: "This branch is outside your access." },
        { status: 403 },
      );
    if (parsed.data.branchId) {
      const branch = await prisma.branch.findFirst({
        where: { id: branchId, isActive: true },
        select: { id: true },
      });
      if (!branch)
        return NextResponse.json(
          { error: "Choose an active branch." },
          { status: 400 },
        );
    }

    const startsAt =
      parsed.data.startsAt === undefined
        ? current.startsAt
        : dateValue(parsed.data.startsAt);
    const endsAt =
      parsed.data.endsAt === undefined
        ? current.endsAt
        : dateValue(parsed.data.endsAt);
    if (
      (parsed.data.startsAt && !startsAt) ||
      (parsed.data.endsAt && !endsAt) ||
      (startsAt && endsAt && endsAt < startsAt)
    )
      return NextResponse.json(
        { error: "The package availability date range is invalid." },
        { status: 400 },
      );
    const adultPrice =
      parsed.data.adultPrice === undefined
        ? undefined
        : new Prisma.Decimal(parsed.data.adultPrice);
    const childPrice =
      parsed.data.childPrice === undefined
        ? undefined
        : new Prisma.Decimal(parsed.data.childPrice);
    if (adultPrice?.lte(0) || childPrice?.lt(0))
      return NextResponse.json(
        {
          error:
            "Adult price must be positive and child price cannot be negative.",
        },
        { status: 400 },
      );

    await prisma.$transaction(async (tx) => {
      await tx.package.update({
        where: { id: packageId },
        data: {
          ...(parsed.data.branchId ? { branchId } : {}),
          ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
          ...(parsed.data.description !== undefined
            ? { description: parsed.data.description || null }
            : {}),
          ...(parsed.data.packageType
            ? { packageType: parsed.data.packageType }
            : {}),
          ...(adultPrice ? { basePrice: adultPrice } : {}),
          ...(childPrice ? { childPrice } : {}),
          ...(parsed.data.capacity !== undefined
            ? { capacity: parsed.data.capacity }
            : {}),
          ...(parsed.data.operatingHours
            ? { operatingHours: parsed.data.operatingHours }
            : {}),
          ...(parsed.data.imageUrl !== undefined
            ? { imageUrl: parsed.data.imageUrl || null }
            : {}),
          ...(parsed.data.startsAt !== undefined ? { startsAt } : {}),
          ...(parsed.data.endsAt !== undefined ? { endsAt } : {}),
          ...(parsed.data.isActive !== undefined
            ? { isActive: parsed.data.isActive }
            : {}),
        },
      });
      if (parsed.data.inclusions !== undefined) {
        await tx.packageInclusion.deleteMany({ where: { packageId } });
        if (parsed.data.inclusions.length)
          await tx.packageInclusion.createMany({
            data: parsed.data.inclusions.map((description, sortOrder) => ({
              packageId,
              description,
              sortOrder,
            })),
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
        { error: "A package with this name already exists at that branch." },
        { status: 409 },
      );
    return NextResponse.json(
      { error: "The local database could not update this package." },
      { status: 503 },
    );
  }
}
