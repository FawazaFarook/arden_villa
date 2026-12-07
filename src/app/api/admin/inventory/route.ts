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

const quantitySchema = z.string().regex(/^\d{1,10}(?:\.\d{1,3})?$/);
const itemSchema = z.object({
  branchId: z.string().min(1).max(64),
  name: z.string().trim().min(2).max(120),
  sku: z.string().trim().max(80).optional(),
  unit: z.string().trim().min(1).max(30),
  openingStock: quantitySchema,
  reorderLevel: quantitySchema,
  unitCost: z
    .union([z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/), z.literal("")])
    .optional(),
});

const inventoryRoles = [
  "SUPER_ADMIN",
  "ADMIN",
  "BRANCH_MANAGER",
  "RECEPTION",
  "HOUSEKEEPING",
  "FINANCE",
];
function canUseInventory(role: string) {
  return inventoryRoles.includes(role);
}

export async function GET() {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to view inventory." },
      { status: 401 },
    );
  if (!canUseInventory(user.role))
    return NextResponse.json(
      { error: "You do not have permission to view inventory." },
      { status: 403 },
    );
  const branchIds = accessibleBranchIds(user);
  try {
    const [items, branches] = await Promise.all([
      prisma.inventoryItem.findMany({
        where: branchIds === null ? {} : { branchId: { in: branchIds } },
        orderBy: [{ isActive: "desc" }, { name: "asc" }],
        include: {
          branch: { select: { name: true, currency: true } },
          movements: { orderBy: { createdAt: "desc" }, take: 8 },
        },
      }),
      prisma.branch.findMany({
        where: {
          ...(branchIds === null ? {} : { id: { in: branchIds } }),
          isActive: true,
        },
        orderBy: { name: "asc" },
        select: { id: true, name: true, currency: true },
      }),
    ]);
    return NextResponse.json({
      items: items.map((item) => ({
        ...item,
        quantityOnHand: item.quantityOnHand.toString(),
        reorderLevel: item.reorderLevel.toString(),
        unitCost: item.unitCost?.toString() ?? "",
        movements: item.movements.map((movement) => ({
          ...movement,
          quantity: movement.quantity.toString(),
          unitCost: movement.unitCost?.toString() ?? "",
        })),
      })),
      branches,
    });
  } catch {
    return NextResponse.json(
      { error: "The local database could not load inventory." },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to add inventory items." },
      { status: 401 },
    );
  if (!canUseInventory(user.role))
    return NextResponse.json(
      { error: "You do not have permission to add inventory items." },
      { status: 403 },
    );
  const parsed = itemSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      { error: "Complete the item name, branch, unit and stock details." },
      { status: 400 },
    );
  if (!canAccessBranch(user, parsed.data.branchId))
    return NextResponse.json(
      { error: "This branch is outside your access." },
      { status: 403 },
    );
  const openingStock = new Prisma.Decimal(parsed.data.openingStock);
  const reorderLevel = new Prisma.Decimal(parsed.data.reorderLevel);
  const unitCost = parsed.data.unitCost
    ? new Prisma.Decimal(parsed.data.unitCost)
    : null;
  if (openingStock.lt(0) || reorderLevel.lt(0) || unitCost?.lt(0))
    return NextResponse.json(
      { error: "Stock quantities and costs cannot be negative." },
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
    const item = await prisma.$transaction(async (tx) => {
      const created = await tx.inventoryItem.create({
        data: {
          branchId: branch.id,
          name: parsed.data.name,
          sku: parsed.data.sku || null,
          unit: parsed.data.unit,
          quantityOnHand: openingStock,
          reorderLevel,
          unitCost,
        },
      });
      if (openingStock.gt(0))
        await tx.inventoryMovement.create({
          data: {
            itemId: created.id,
            type: "RECEIPT",
            quantity: openingStock,
            unitCost,
            notes: "Opening stock",
          },
        });
      return created;
    });
    return NextResponse.json({ itemId: item.id }, { status: 201 });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    )
      return NextResponse.json(
        {
          error:
            "An inventory item with this SKU already exists at the branch.",
        },
        { status: 409 },
      );
    return NextResponse.json(
      { error: "The local database could not save this inventory item." },
      { status: 503 },
    );
  }
}
