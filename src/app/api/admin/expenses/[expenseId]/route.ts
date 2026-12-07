import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { canAccessBranch, getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const reviewerRoles = ["SUPER_ADMIN", "ADMIN", "BRANCH_MANAGER", "FINANCE"];
const updateSchema = z.object({
  status: z.enum(["APPROVED", "REJECTED", "PAID"]),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ expenseId: string }> },
) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to review expenses." },
      { status: 401 },
    );
  if (!reviewerRoles.includes(user.role))
    return NextResponse.json(
      { error: "You do not have permission to approve expenses." },
      { status: 403 },
    );
  const { expenseId } = await context.params;
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      { error: "Choose an expense status." },
      { status: 400 },
    );
  try {
    const current = await prisma.expense.findUnique({
      where: { id: expenseId },
      select: { branchId: true, submittedById: true, status: true },
    });
    if (!current)
      return NextResponse.json(
        { error: "Expense not found." },
        { status: 404 },
      );
    if (!canAccessBranch(user, current.branchId))
      return NextResponse.json(
        { error: "This expense is outside your branch access." },
        { status: 403 },
      );
    if (
      parsed.data.status === "APPROVED" ||
      parsed.data.status === "REJECTED"
    ) {
      if (current.status !== "SUBMITTED")
        return NextResponse.json(
          { error: "Only submitted expenses can be approved or rejected." },
          { status: 409 },
        );
      if (current.submittedById === user.id)
        return NextResponse.json(
          { error: "You cannot approve or reject your own expense." },
          { status: 403 },
        );
    } else if (current.status !== "APPROVED")
      return NextResponse.json(
        { error: "Only approved expenses can be marked paid." },
        { status: 409 },
      );

    await prisma.expense.update({
      where: { id: expenseId },
      data: {
        status: parsed.data.status,
        ...(parsed.data.status === "APPROVED" ||
        parsed.data.status === "REJECTED"
          ? { approvedById: user.id, approvedAt: new Date() }
          : {}),
      },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    )
      return NextResponse.json(
        { error: "Expense not found." },
        { status: 404 },
      );
    return NextResponse.json(
      { error: "The local database could not update this expense." },
      { status: 503 },
    );
  }
}
