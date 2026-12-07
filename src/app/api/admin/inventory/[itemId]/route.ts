import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { canAccessBranch, getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const updateSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    sku: z.string().trim().max(80).nullable().optional(),
    unit: z.string().trim().min(1).max(30).optional(),
    reorderLevel: z
      .string()
      .regex(/^\d{1,10}(?:\.\d{1,3})?$/)
      .optional(),
    unitCost: z
      .union([
        z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/),
        z.literal(""),
        z.null(),
      ])
      .optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0);

export async function PATCH(
  request: Request,
  context: { params: Promise<{ itemId: string }> },
) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to update inventory items." },
      { status: 401 },
    );
  if (
    ![
      "SUPER_ADMIN",
      "ADMIN",
      "BRANCH_MANAGER",
      "RECEPTION",
      "HOUSEKEEPING",
      "FINANCE",
    ].includes(user.role)
  )
    return NextResponse.json(
      { error: "You do not have permission to update inventory items." },
      { status: 403 },
    );
  const { itemId } = await context.params;
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      { error: "Provide valid item details." },
      { status: 400 },
    );
  try {
    const item = await prisma.inventoryItem.findUnique({
      where: { id: itemId },
      select: { branchId: true },
    });
    if (!item)
      return NextResponse.json(
        { error: "Inventory item not found." },
        { status: 404 },
      );
    if (!canAccessBranch(user, item.branchId))
      return NextResponse.json(
        { error: "This item is outside your branch access." },
        { status: 403 },
      );
    const unitCost =
      parsed.data.unitCost === undefined
        ? undefined
        : parsed.data.unitCost
          ? new Prisma.Decimal(parsed.data.unitCost)
          : null;
    const reorderLevel =
      parsed.data.reorderLevel === undefined
        ? undefined
        : new Prisma.Decimal(parsed.data.reorderLevel);
    if (unitCost?.lt(0) || reorderLevel?.lt(0))
      return NextResponse.json(
        { error: "Stock thresholds and costs cannot be negative." },
        { status: 400 },
      );
    await prisma.inventoryItem.update({
      where: { id: itemId },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.sku !== undefined
          ? { sku: parsed.data.sku || null }
          : {}),
        ...(parsed.data.unit ? { unit: parsed.data.unit } : {}),
        ...(reorderLevel ? { reorderLevel } : {}),
        ...(unitCost !== undefined ? { unitCost } : {}),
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
        { error: "An item with this SKU already exists at this branch." },
        { status: 409 },
      );
    return NextResponse.json(
      { error: "The local database could not update this item." },
      { status: 503 },
    );
  }
}
