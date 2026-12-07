import { Prisma } from "@prisma/client";
import { accessibleBranchIds } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export type StaffScope = {
  role: string;
  staffAssignments: Array<{ branchId: string }>;
};

export type AdminOverview = {
  businessDate: string;
  branches: number;
  rooms: number;
  occupiedRooms: number;
  occupancyRate: number;
  arrivalsToday: number;
  departuresToday: number;
  activeStays: number;
  monthlyRevenue: string;
  currency: string;
  openHousekeeping: number;
  openMaintenance: number;
  lowStockItems: number;
  recentReservations: Array<{
    id: string;
    bookingReference: string;
    status: string;
    checkIn: string;
    checkOut: string;
    totalAmount: string;
    guestName: string;
    branchName: string;
  }>;
};

function colomboDay(date: Date) {
  const dateOnly = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
  }).format(date);
  return new Date(`${dateOnly}T00:00:00.000Z`);
}

export async function getAdminOverview(
  user: StaffScope,
): Promise<AdminOverview> {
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
    recent,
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
    prisma.payment.findMany({
      where: {
        ...branchFilter,
        status: { in: ["PAID", "PARTIALLY_REFUNDED"] },
        paidAt: { gte: monthStart, lt: tomorrow },
      },
      select: { amount: true, refunds: { select: { amount: true } } },
    }),
    prisma.housekeepingTask.count({
      where: {
        ...branchFilter,
        status: { in: ["QUEUED", "IN_PROGRESS", "INSPECTED"] },
      },
    }),
    prisma.maintenanceRequest.count({
      where: {
        ...branchFilter,
        status: {
          in: [
            "REPORTED",
            "SCHEDULED",
            "ASSIGNED",
            "IN_PROGRESS",
            "WAITING_FOR_PARTS",
          ],
        },
      },
    }),
    prisma.inventoryItem.count({
      where: {
        ...branchFilter,
        isActive: true,
        quantityOnHand: { lte: prisma.inventoryItem.fields.reorderLevel },
      },
    }),
    prisma.reservation.findMany({
      where: branchFilter,
      orderBy: { createdAt: "desc" },
      take: 6,
      select: {
        id: true,
        bookingReference: true,
        status: true,
        checkIn: true,
        checkOut: true,
        totalAmount: true,
        guest: { select: { fullName: true } },
        branch: { select: { name: true } },
      },
    }),
  ]);

  const netMonthlyRevenue = monthlyRevenue.reduce((sum, payment) => {
    const refunded = payment.refunds.reduce(
      (refundSum, refund) => refundSum.plus(refund.amount),
      new Prisma.Decimal(0),
    );
    return sum.plus(payment.amount.minus(refunded));
  }, new Prisma.Decimal(0));

  return {
    businessDate: day.toISOString().slice(0, 10),
    branches,
    rooms,
    occupiedRooms,
    occupancyRate: rooms > 0 ? Math.round((occupiedRooms / rooms) * 100) : 0,
    arrivalsToday,
    departuresToday,
    activeStays,
    monthlyRevenue: netMonthlyRevenue.toString(),
    currency: "LKR",
    openHousekeeping,
    openMaintenance,
    lowStockItems,
    recentReservations: recent.map((reservation) => ({
      id: reservation.id,
      bookingReference: reservation.bookingReference,
      status: reservation.status,
      checkIn: reservation.checkIn.toISOString().slice(0, 10),
      checkOut: reservation.checkOut.toISOString().slice(0, 10),
      totalAmount: reservation.totalAmount.toString(),
      guestName: reservation.guest.fullName,
      branchName: reservation.branch.name,
    })),
  };
}
