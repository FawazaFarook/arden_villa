import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  canAccessBranch,
  canManageOperations,
  getCurrentUser,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const movementSchema = z.object({
  itemId: z.string().min(1).max(64),
  type: z.enum(["RECEIPT", "ISSUE", "ADJUSTMENT", "WASTE"]),
  quantity: z.string().regex(/^-?\d{1,10}(?:\.\d{1,3})?$/),
  unitCost: z
    .union([z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/), z.literal("")])
    .optional(),
  reference: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(1000).optional(),
});

export async function POST(request: Request) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to record inventory movements." },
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
      { error: "You do not have permission to record inventory movements." },
      { status: 403 },
    );
  const parsed = movementSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return NextResponse.json(
      { error: "Complete the movement type and quantity." },
      { status: 400 },
    );
  const quantity = new Prisma.Decimal(parsed.data.quantity);
  if (
    quantity.isZero() ||
    (parsed.data.type !== "ADJUSTMENT" && quantity.lt(0))
  )
    return NextResponse.json(
      {
        error:
          "Enter a positive quantity; adjustments may be positive or negative.",
      },
      { status: 400 },
    );
  const unitCost = parsed.data.unitCost
    ? new Prisma.Decimal(parsed.data.unitCost)
    : null;
  if (unitCost?.lt(0))
    return NextResponse.json(
      { error: "Unit cost cannot be negative." },
      { status: 400 },
    );

  try {
    const item = await prisma.inventoryItem.findUnique({
      where: { id: parsed.data.itemId },
      select: { id: true, branchId: true, quantityOnHand: true },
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
    const movement = await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${item.id}))`;
        const current = await tx.inventoryItem.findUniqueOrThrow({
          where: { id: item.id },
          select: { quantityOnHand: true, branchId: true },
        });
        const delta =
          parsed.data.type === "RECEIPT"
            ? quantity
            : parsed.data.type === "ADJUSTMENT"
              ? quantity
              : quantity.negated();
        const updatedQuantity = new Prisma.Decimal(current.quantityOnHand).plus(
          delta,
        );
        if (updatedQuantity.lt(0)) throw new Error("INSUFFICIENT_STOCK");
        await tx.inventoryItem.update({
          where: { id: item.id },
          data: {
            quantityOnHand: updatedQuantity,
            ...(unitCost ? { unitCost } : {}),
          },
        });
        return tx.inventoryMovement.create({
          data: {
            itemId: item.id,
            type: parsed.data.type,
            quantity,
            unitCost,
            reference: parsed.data.reference || null,
            notes: parsed.data.notes || null,
          },
          select: { id: true },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    return NextResponse.json({ movementId: movement.id }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "INSUFFICIENT_STOCK")
      return NextResponse.json(
        { error: "This movement would make the on-hand stock negative." },
        { status: 409 },
      );
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2034"
    )
      return NextResponse.json(
        { error: "Stock changed while recording. Refresh and try again." },
        { status: 409 },
      );
    return NextResponse.json(
      { error: "The local database could not record this movement." },
      { status: 503 },
    );
  }
}
