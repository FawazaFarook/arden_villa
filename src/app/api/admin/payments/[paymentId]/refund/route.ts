import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { accessibleBranchIds, getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const refundSchema = z.object({
  amount: z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/),
  reason: z.string().trim().min(3).max(500),
  reference: z.string().trim().max(120).optional(),
  idempotencyKey: z.string().uuid(),
});
const paymentRoles = [
  "SUPER_ADMIN",
  "ADMIN",
  "BRANCH_MANAGER",
  "RECEPTION",
  "FINANCE",
];

export async function POST(
  request: Request,
  context: { params: Promise<{ paymentId: string }> },
) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to record a refund." },
      { status: 401 },
    );
  if (!paymentRoles.includes(user.role))
    return NextResponse.json(
      { error: "You do not have permission to record refunds." },
      { status: 403 },
    );

  const { paymentId } = await context.params;
  const parsed = refundSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      { error: "Enter a valid amount, reason, and request key." },
      { status: 400 },
    );
  const amount = new Prisma.Decimal(parsed.data.amount);
  if (amount.lte(0))
    return NextResponse.json(
      { error: "Refund amount must be greater than zero." },
      { status: 400 },
    );

  const branchIds = accessibleBranchIds(user);
  const branchScope = branchIds === null ? {} : { branchId: { in: branchIds } };
  try {
    const previous = await prisma.paymentTransaction.findUnique({
      where: { idempotencyKey: parsed.data.idempotencyKey },
      select: { paymentId: true, type: true },
    });
    if (previous) {
      if (previous.paymentId !== paymentId || previous.type !== "REFUND")
        return NextResponse.json(
          { error: "This request key has already been used." },
          { status: 409 },
        );
      return NextResponse.json({ success: true });
    }

    await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${paymentId}))`;
        const payment = await tx.payment.findFirst({
          where: { id: paymentId, ...branchScope },
          select: {
            id: true,
            amount: true,
            status: true,
            refunds: { select: { amount: true } },
          },
        });
        if (!payment) throw new Error("PAYMENT_NOT_FOUND");
        const refunded = payment.refunds.reduce(
          (sum, refund) => sum.plus(refund.amount),
          new Prisma.Decimal(0),
        );
        const refundable = payment.amount.minus(refunded);
        if (amount.gt(refundable)) throw new Error("REFUND_EXCEEDS_REMAINDER");

        await tx.refund.create({
          data: {
            paymentId,
            recordedById: user.id,
            amount,
            reason: parsed.data.reason,
            reference: parsed.data.reference || null,
          },
        });
        await tx.paymentTransaction.create({
          data: {
            paymentId,
            recordedById: user.id,
            type: "REFUND",
            amount,
            reference: parsed.data.reference || null,
            idempotencyKey: parsed.data.idempotencyKey,
          },
        });
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: amount.eq(refundable) ? "REFUNDED" : "PARTIALLY_REFUNDED",
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    return NextResponse.json({ success: true }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "PAYMENT_NOT_FOUND")
      return NextResponse.json(
        { error: "Payment not found." },
        { status: 404 },
      );
    if (message === "REFUND_EXCEEDS_REMAINDER")
      return NextResponse.json(
        { error: "Refund amount exceeds the unrefunded payment balance." },
        { status: 409 },
      );
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const previous = await prisma.paymentTransaction
        .findUnique({
          where: { idempotencyKey: parsed.data.idempotencyKey },
          select: { paymentId: true, type: true },
        })
        .catch(() => null);
      if (previous?.paymentId === paymentId && previous.type === "REFUND")
        return NextResponse.json({ success: true });
      return NextResponse.json(
        {
          error: "This refund request conflicts with an existing transaction.",
        },
        { status: 409 },
      );
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2034"
    )
      return NextResponse.json(
        {
          error:
            "The refundable balance changed. Refresh the ledger and try again.",
        },
        { status: 409 },
      );
    return NextResponse.json(
      { error: "The local database could not record this refund." },
      { status: 503 },
    );
  }
}
