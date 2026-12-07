import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { accessibleBranchIds, getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const reportRoles = ["SUPER_ADMIN", "ADMIN", "BRANCH_MANAGER", "FINANCE"];

function startOfMonth(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

export async function GET() {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to view financial reports." },
      { status: 401 },
    );
  if (!reportRoles.includes(user.role))
    return NextResponse.json(
      { error: "You do not have permission to view financial reports." },
      { status: 403 },
    );
  const branchIds = accessibleBranchIds(user);
  const branchWhere = branchIds === null ? {} : { branchId: { in: branchIds } };
  const branchFilter = branchIds === null ? {} : { id: { in: branchIds } };
  const currentMonth = startOfMonth(new Date());
  const rangeStart = new Date(
    Date.UTC(currentMonth.getUTCFullYear(), currentMonth.getUTCMonth() - 5, 1),
  );
  const nextMonth = new Date(
    Date.UTC(currentMonth.getUTCFullYear(), currentMonth.getUTCMonth() + 1, 1),
  );

  try {
    const [
      branches,
      rooms,
      reservationCounts,
      packageCount,
      guests,
      paymentRows,
      refundRows,
      expenseRows,
    ] = await Promise.all([
      prisma.branch.findMany({
        where: branchFilter,
        orderBy: { name: "asc" },
        select: { id: true, name: true, currency: true },
      }),
      prisma.room.findMany({
        where: {
          ...(branchIds === null ? {} : { branchId: { in: branchIds } }),
          status: { not: "INACTIVE" },
        },
        select: { id: true, branchId: true, status: true },
      }),
      prisma.reservation.groupBy({
        by: ["status"],
        where: branchWhere,
        _count: { _all: true },
      }),
      prisma.packageReservation.count({
        where: { ...branchWhere, status: { notIn: ["CANCELLED", "REJECTED"] } },
      }),
      prisma.reservation.findMany({
        where: branchWhere,
        distinct: ["guestId"],
        select: { guestId: true },
      }),
      prisma.payment.findMany({
        where: {
          ...branchWhere,
          status: { in: ["PAID", "REFUNDED", "PARTIALLY_REFUNDED"] },
          paidAt: { gte: rangeStart, lt: nextMonth },
        },
        select: { branchId: true, amount: true, currency: true, paidAt: true },
      }),
      prisma.refund.findMany({
        where: {
          refundedAt: { gte: rangeStart, lt: nextMonth },
          ...(branchIds === null
            ? {}
            : { payment: { is: { branchId: { in: branchIds } } } }),
        },
        select: {
          amount: true,
          refundedAt: true,
          payment: { select: { branchId: true } },
        },
      }),
      prisma.expense.findMany({
        where: {
          ...branchWhere,
          status: { in: ["APPROVED", "PAID"] },
          incurredAt: { gte: rangeStart, lt: nextMonth },
        },
        select: { branchId: true, amount: true, incurredAt: true },
      }),
    ]);

    const currencies = [...new Set(branches.map((branch) => branch.currency))];
    const summaryCurrency =
      currencies.length > 1 ? null : (currencies[0] ?? "LKR");
    const grossRevenue = paymentRows.reduce(
      (sum, payment) => sum.plus(payment.amount),
      new Prisma.Decimal(0),
    );
    const totalRefunds = refundRows.reduce(
      (sum, refund) => sum.plus(refund.amount),
      new Prisma.Decimal(0),
    );
    const totalRevenue = grossRevenue.minus(totalRefunds);
    const totalExpenses = expenseRows.reduce(
      (sum, expense) => sum.plus(expense.amount),
      new Prisma.Decimal(0),
    );
    const statusCount = (status: string) =>
      reservationCounts.find((item) => item.status === status)?._count._all ??
      0;
    const monthly = summaryCurrency
      ? Array.from({ length: 6 }, (_, index) => {
          const date = new Date(
            Date.UTC(
              rangeStart.getUTCFullYear(),
              rangeStart.getUTCMonth() + index,
              1,
            ),
          );
          const end = new Date(
            Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1),
          );
          const revenue = paymentRows
            .filter(
              (payment) =>
                payment.currency === summaryCurrency &&
                payment.paidAt &&
                payment.paidAt >= date &&
                payment.paidAt < end,
            )
            .reduce(
              (sum, payment) => sum.plus(payment.amount),
              new Prisma.Decimal(0),
            )
            .minus(
              refundRows
                .filter(
                  (refund) =>
                    refund.refundedAt >= date && refund.refundedAt < end,
                )
                .reduce(
                  (sum, refund) => sum.plus(refund.amount),
                  new Prisma.Decimal(0),
                ),
            );
          const expenses = expenseRows
            .filter(
              (expense) =>
                expense.incurredAt >= date && expense.incurredAt < end,
            )
            .reduce(
              (sum, expense) => sum.plus(expense.amount),
              new Prisma.Decimal(0),
            );
          return {
            month: date.toISOString().slice(0, 7),
            revenue: revenue.toString(),
            expenses: expenses.toString(),
          };
        })
      : [];
    const byBranch = branches.map((branch) => {
      const branchRooms = rooms.filter((room) => room.branchId === branch.id);
      const occupiedRooms = branchRooms.filter(
        (room) => room.status === "OCCUPIED",
      ).length;
      const revenue = paymentRows
        .filter((payment) => payment.branchId === branch.id)
        .reduce(
          (sum, payment) => sum.plus(payment.amount),
          new Prisma.Decimal(0),
        )
        .minus(
          refundRows
            .filter((refund) => refund.payment.branchId === branch.id)
            .reduce(
              (sum, refund) => sum.plus(refund.amount),
              new Prisma.Decimal(0),
            ),
        );
      const expenses = expenseRows
        .filter((expense) => expense.branchId === branch.id)
        .reduce(
          (sum, expense) => sum.plus(expense.amount),
          new Prisma.Decimal(0),
        );
      return {
        id: branch.id,
        name: branch.name,
        currency: branch.currency,
        rooms: branchRooms.length,
        occupiedRooms,
        occupancyRate: branchRooms.length
          ? Math.round((occupiedRooms / branchRooms.length) * 100)
          : 0,
        revenue: revenue.toString(),
        expenses: expenses.toString(),
      };
    });

    return NextResponse.json({
      period: {
        start: rangeStart.toISOString().slice(0, 10),
        end: new Date(nextMonth.getTime() - 86_400_000)
          .toISOString()
          .slice(0, 10),
      },
      summary: {
        branches: branches.length,
        rooms: rooms.length,
        occupiedRooms: rooms.filter((room) => room.status === "OCCUPIED")
          .length,
        guests: guests.length,
        reservations: reservationCounts.reduce(
          (sum, item) => sum + item._count._all,
          0,
        ),
        pendingReservations: statusCount("PENDING"),
        packageReservations: packageCount,
        revenue: summaryCurrency ? totalRevenue.toString() : null,
        expenses: summaryCurrency ? totalExpenses.toString() : null,
        net: summaryCurrency
          ? totalRevenue.minus(totalExpenses).toString()
          : null,
        currency: summaryCurrency,
      },
      monthly,
      branches: byBranch,
    });
  } catch {
    return NextResponse.json(
      { error: "The local database could not generate reports." },
      { status: 503 },
    );
  }
}
