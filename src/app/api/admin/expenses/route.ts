import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  accessibleBranchIds,
  canAccessBranch,
  getCurrentUser,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const expenseRoles = ["SUPER_ADMIN", "ADMIN", "BRANCH_MANAGER", "FINANCE"];
const categories = [
  "ELECTRICITY",
  "WATER",
  "INTERNET",
  "CLEANING_SUPPLIES",
  "MAINTENANCE",
  "STAFF",
  "FOOD_BEVERAGES",
  "POOL_MAINTENANCE",
  "EVENT",
  "OTHER",
] as const;
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const expenseSchema = z.object({
  branchId: z.string().min(1).max(64),
  category: z.enum(categories),
  description: z.string().trim().min(3).max(500),
  amount: z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/),
  incurredAt: dateSchema,
  receiptUrl: z
    .union([z.string().url().max(2048), z.literal("")])
    .optional()
    .refine((value) => !value || /^https?:\/\//i.test(value)),
});

function canUseExpenses(role: string) {
  return expenseRoles.includes(role);
}

export async function GET() {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to view expenses." },
      { status: 401 },
    );
  if (!canUseExpenses(user.role))
    return NextResponse.json(
      { error: "You do not have permission to view expenses." },
      { status: 403 },
    );
  const branchIds = accessibleBranchIds(user);
  const where = branchIds === null ? {} : { branchId: { in: branchIds } };
  const branchWhere = branchIds === null ? {} : { id: { in: branchIds } };
  try {
    const [expenses, branches, reviewers] = await Promise.all([
      prisma.expense.findMany({
        where,
        orderBy: [{ incurredAt: "desc" }, { createdAt: "desc" }],
        take: 300,
        include: {
          branch: { select: { name: true, currency: true } },
          submittedBy: { select: { fullName: true } },
          approvedBy: { select: { fullName: true } },
        },
      }),
      prisma.branch.findMany({
        where: { ...branchWhere, isActive: true },
        orderBy: { name: "asc" },
        select: { id: true, name: true, currency: true },
      }),
      prisma.user.findMany({
        where: {
          status: "ACTIVE",
          role: { in: ["SUPER_ADMIN", "ADMIN", "BRANCH_MANAGER", "FINANCE"] },
        },
        orderBy: { fullName: "asc" },
        select: { id: true, fullName: true, role: true },
      }),
    ]);
    return NextResponse.json({
      expenses: expenses.map((expense) => ({
        ...expense,
        amount: expense.amount.toString(),
      })),
      branches,
      reviewers,
      categories,
    });
  } catch {
    return NextResponse.json(
      { error: "The local database could not load expense records." },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to record expenses." },
      { status: 401 },
    );
  if (!canUseExpenses(user.role))
    return NextResponse.json(
      { error: "You do not have permission to record expenses." },
      { status: 403 },
    );
  const parsed = expenseSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return NextResponse.json(
      { error: "Complete the branch, expense category, amount and date." },
      { status: 400 },
    );
  if (!canAccessBranch(user, parsed.data.branchId))
    return NextResponse.json(
      { error: "This branch is outside your access." },
      { status: 403 },
    );
  const incurredAt = new Date(`${parsed.data.incurredAt}T00:00:00.000Z`);
  if (
    Number.isNaN(incurredAt.getTime()) ||
    incurredAt.toISOString().slice(0, 10) !== parsed.data.incurredAt
  )
    return NextResponse.json(
      { error: "Choose a valid expense date." },
      { status: 400 },
    );
  const amount = new Prisma.Decimal(parsed.data.amount);
  if (amount.lte(0))
    return NextResponse.json(
      { error: "Expense amount must be greater than zero." },
      { status: 400 },
    );
  try {
    const branch = await prisma.branch.findFirst({
      where: { id: parsed.data.branchId, isActive: true },
      select: { id: true, currency: true },
    });
    if (!branch)
      return NextResponse.json(
        { error: "Choose an active branch." },
        { status: 400 },
      );
    const expense = await prisma.expense.create({
      data: {
        branchId: branch.id,
        submittedById: user.id,
        category: parsed.data.category,
        description: parsed.data.description,
        amount,
        currency: branch.currency,
        receiptUrl: parsed.data.receiptUrl || null,
        status: "SUBMITTED",
        incurredAt,
        submittedAt: new Date(),
      },
      select: { id: true, status: true },
    });
    return NextResponse.json({ expense }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "The local database could not save this expense." },
      { status: 503 },
    );
  }
}
