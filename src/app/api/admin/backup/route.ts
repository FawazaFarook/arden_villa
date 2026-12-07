import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to create a backup." },
      { status: 401 },
    );
  if (user.role !== "SUPER_ADMIN")
    return NextResponse.json(
      { error: "Only a super administrator can export a full-system backup." },
      { status: 403 },
    );
  const startedAt = new Date();
  try {
    const [
      branches,
      users,
      rooms,
      reservations,
      payments,
      packages,
      packageReservations,
      venues,
      eventReservations,
      housekeeping,
      maintenance,
      expenses,
      reviews,
      inventoryItems,
      inventoryMovements,
    ] = await Promise.all([
      prisma.branch.findMany(),
      prisma.user.findMany({
        select: {
          id: true,
          email: true,
          fullName: true,
          phone: true,
          role: true,
          status: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      prisma.room.findMany({
        include: { category: true, facilities: true, images: true },
      }),
      prisma.reservation.findMany({
        include: {
          rooms: { include: { nightRates: true } },
          history: true,
          cancellation: true,
          checkInRecord: true,
          checkOutRecord: true,
        },
      }),
      prisma.payment.findMany({
        include: {
          transactions: {
            select: {
              id: true,
              type: true,
              amount: true,
              reference: true,
              createdAt: true,
            },
          },
          refunds: true,
        },
      }),
      prisma.package.findMany({ include: { inclusions: true } }),
      prisma.packageReservation.findMany(),
      prisma.eventVenue.findMany(),
      prisma.eventReservation.findMany(),
      prisma.housekeepingTask.findMany(),
      prisma.maintenanceRequest.findMany(),
      prisma.expense.findMany(),
      prisma.review.findMany(),
      prisma.inventoryItem.findMany(),
      prisma.inventoryMovement.findMany(),
    ]);
    const backup = {
      format: "arden-villa-database-export",
      version: 1,
      exportedAt: new Date().toISOString(),
      contains:
        "Operational records. Password hashes, sessions, tokens, and authentication secrets are intentionally excluded.",
      data: {
        branches,
        users,
        rooms,
        reservations,
        payments,
        packages,
        packageReservations,
        venues,
        eventReservations,
        housekeeping,
        maintenance,
        expenses,
        reviews,
        inventoryItems,
        inventoryMovements,
      },
    };
    const content = JSON.stringify(backup, null, 2);
    const checksum = createHash("sha256").update(content).digest("hex");
    const filename = `arden-villa-backup-${startedAt.toISOString().replaceAll(":", "-").replaceAll(".", "-")}.json`;
    await prisma.backupRecord.create({
      data: {
        filename,
        status: "COMPLETED",
        byteSize: Buffer.byteLength(content),
        checksum,
        completedAt: new Date(),
      },
    });
    return new NextResponse(content, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Backup-Checksum": checksum,
        "X-Request-ID": randomBytes(8).toString("hex"),
      },
    });
  } catch {
    await prisma.backupRecord
      .create({
        data: {
          filename: `backup-failed-${startedAt.toISOString()}`,
          status: "FAILED",
          errorMessage: "Local database export failed.",
        },
      })
      .catch(() => null);
    return NextResponse.json(
      { error: "The local database could not create a backup export." },
      { status: 503 },
    );
  }
}
