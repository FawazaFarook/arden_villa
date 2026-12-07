import { NextResponse } from "next/server";
import { accessibleBranchIds, getCurrentUser, isStaffRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function colomboDay(date: Date) {
  const dateOnly = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
  }).format(date);
  return new Date(`${dateOnly}T00:00:00.000Z`);
}

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user || !isStaffRole(user.role))
      return NextResponse.json(
        { error: "Not authorized." },
        { status: user ? 403 : 401 },
      );

    const branchIds = accessibleBranchIds(user);
    const branchFilter =
      branchIds === null ? {} : { branchId: { in: branchIds } };
    const day = colomboDay(new Date());
    const tomorrow = new Date(day.getTime() + 86_400_000);
    const monthStart = new Date(
      Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), 1),
    );

    const [
      branches,
      rooms,
      occupiedRooms,
      arrivalsToday,
      departuresToday,
      activeStays,
      monthlyRevenue,
      openHousekeeping,
      openMaintenance,
      lowStockItems,
    ] = await Promise.all([
      prisma.branch.count({
        where: {
          ...(branchIds === null ? {} : { id: { in: branchIds } }),
          isActive: true,
        },
      }),
      prisma.room.count({
        where: { ...branchFilter, status: { not: "INACTIVE" } },
      }),
      prisma.room.count({
        where: {
          ...branchFilter,
          reservations: {
            some: {
              reservation: {
                is: {
                  status: "CHECKED_IN",
                  checkIn: { lte: day },
                  checkOut: { gt: day },
                },
              },
            },
          },
        },
      }),
      prisma.reservation.count({
        where: {
          ...branchFilter,
          checkIn: day,
          status: { in: ["PENDING", "CONFIRMED"] },
        },
      }),
      prisma.reservation.count({
        where: { ...branchFilter, checkOut: day, status: "CHECKED_IN" },
      }),
      prisma.reservation.count({
        where: {
          ...branchFilter,
          checkIn: { lte: day },
          checkOut: { gt: day },
          status: "CHECKED_IN",
        },
      }),
      prisma.payment.aggregate({
        where: {
          ...branchFilter,
          status: "PAID",
          paidAt: { gte: monthStart, lt: tomorrow },
        },
        _sum: { amount: true },
      }),
      prisma.housekeepingTask.count({
        where: { ...branchFilter, status: { in: ["QUEUED", "IN_PROGRESS"] } },
      }),
      prisma.maintenanceRequest.count({
        where: {
          ...branchFilter,
          status: { in: ["REPORTED", "SCHEDULED", "IN_PROGRESS"] },
        },
      }),
      prisma.inventoryItem.count({
        where: {
          ...branchFilter,
          isActive: true,
          quantityOnHand: { lte: prisma.inventoryItem.fields.reorderLevel },
        },
      }),
    ]);

    return NextResponse.json({
      businessDate: day.toISOString().slice(0, 10),
      branches,
      rooms,
      occupiedRooms,
      occupancyRate: rooms > 0 ? Math.round((occupiedRooms / rooms) * 100) : 0,
      arrivalsToday,
      departuresToday,
      activeStays,
      monthlyRevenue: monthlyRevenue._sum.amount?.toString() ?? "0",
      currency: "LKR",
      openHousekeeping,
      openMaintenance,
      lowStockItems,
    });
  } catch {
    return NextResponse.json(
      {
        error:
          "The local database is unavailable. Check DATABASE_URL and start PostgreSQL.",
      },
      { status: 503 },
    );
  }
}
