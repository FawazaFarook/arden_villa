ALTER TABLE "Package"
  ADD COLUMN "childPrice" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "capacity" INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN "operatingHours" TEXT NOT NULL DEFAULT '10:00-18:00',
  ADD COLUMN "imageUrl" TEXT;

ALTER TABLE "PackageReservation"
  ADD COLUMN "idempotencyKey" TEXT,
  ADD COLUMN "startTime" TEXT NOT NULL DEFAULT '10:00',
  ADD COLUMN "durationHours" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "adults" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "children" INTEGER NOT NULL DEFAULT 0;

UPDATE "PackageReservation" SET "adults" = "guestCount";

ALTER TABLE "EventReservation"
  ADD COLUMN "idempotencyKey" TEXT;

ALTER TABLE "Payment"
  ADD COLUMN "packageReservationId" TEXT,
  ADD COLUMN "eventReservationId" TEXT;

CREATE UNIQUE INDEX "PackageReservation_idempotencyKey_key" ON "PackageReservation"("idempotencyKey");
CREATE UNIQUE INDEX "EventReservation_idempotencyKey_key" ON "EventReservation"("idempotencyKey");
CREATE INDEX "PackageReservation_packageId_visitDate_status_idx" ON "PackageReservation"("packageId", "visitDate", "status");
CREATE INDEX "EventReservation_venueId_startsAt_endsAt_status_idx" ON "EventReservation"("venueId", "startsAt", "endsAt", "status");
CREATE INDEX "Payment_packageReservationId_status_idx" ON "Payment"("packageReservationId", "status");
CREATE INDEX "Payment_eventReservationId_status_idx" ON "Payment"("eventReservationId", "status");

ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_packageReservationId_fkey"
    FOREIGN KEY ("packageReservationId") REFERENCES "PackageReservation"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "Payment_eventReservationId_fkey"
    FOREIGN KEY ("eventReservationId") REFERENCES "EventReservation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TYPE "MaintenanceStatus" ADD VALUE 'ASSIGNED' BEFORE 'IN_PROGRESS';
ALTER TYPE "MaintenanceStatus" ADD VALUE 'WAITING_FOR_PARTS' BEFORE 'RESOLVED';

ALTER TABLE "BranchStaffAssignment"
  ADD COLUMN "department" TEXT;

ALTER TABLE "HousekeepingTask"
  ADD COLUMN "startedAt" TIMESTAMP(3),
  ADD COLUMN "inspectedAt" TIMESTAMP(3);

ALTER TABLE "MaintenanceRequest"
  ADD COLUMN "maintenanceCost" DECIMAL(12,2),
  ADD COLUMN "repairDetails" TEXT,
  ADD COLUMN "imageUrl" TEXT;
