import "dotenv/config";
import { prisma } from "../src/lib/prisma";

async function main() {
  if (
    process.env.NODE_ENV === "production" ||
    process.env.SEED_DEMO_DATA !== "I_CONFIRM_DEMO_DATA"
  ) {
    console.info(
      "No records inserted. Demo seed requires SEED_DEMO_DATA=I_CONFIRM_DEMO_DATA and a non-production environment.",
    );
    return;
  }

  const branch = await prisma.branch.upsert({
    where: { slug: "demo-only" },
    update: {},
    create: {
      name: "DEMO ONLY — Replace before use",
      slug: "demo-only",
      addressLine1: "DEMO ONLY — Not a real property address",
      city: "Sample locality",
      settings: { create: {} },
    },
  });
  const category = await prisma.roomCategory.upsert({
    where: {
      branchId_name: {
        branchId: branch.id,
        name: "DEMO ONLY — Not real inventory",
      },
    },
    update: {},
    create: {
      branchId: branch.id,
      name: "DEMO ONLY — Not real inventory",
      description: "Synthetic local test record. Do not use for real bookings.",
      baseRate: 1000,
      maxOccupancy: 2,
    },
  });
  await prisma.room.upsert({
    where: {
      branchId_roomNumber: { branchId: branch.id, roomNumber: "DEMO-01" },
    },
    update: {},
    create: {
      branchId: branch.id,
      categoryId: category.id,
      roomNumber: "DEMO-01",
      name: "DEMO ONLY — Remove before use",
      status: "AVAILABLE",
    },
  });
  await prisma.package.upsert({
    where: {
      branchId_name: { branchId: branch.id, name: "DEMO ONLY — Pool day pass" },
    },
    update: {},
    create: {
      branchId: branch.id,
      name: "DEMO ONLY — Pool day pass",
      description:
        "Synthetic local test package. Replace with verified property details before use.",
      packageType: "POOL",
      basePrice: 500,
      childPrice: 250,
      capacity: 20,
      operatingHours: "10:00-18:00",
      inclusions: {
        create: [
          { description: "DEMO ONLY — Pool access", sortOrder: 0 },
          { description: "DEMO ONLY — Poolside seating", sortOrder: 1 },
        ],
      },
    },
  });
  await prisma.eventVenue.upsert({
    where: {
      branchId_name: { branchId: branch.id, name: "DEMO ONLY — Garden cabana" },
    },
    update: {},
    create: {
      branchId: branch.id,
      name: "DEMO ONLY — Garden cabana",
      description:
        "Synthetic venue record. Replace with verified capacity and pricing before use.",
      capacity: 30,
      hourlyRate: 5000,
      halfDayRate: 15000,
      fullDayRate: 25000,
    },
  });
  console.info(
    "Created clearly labeled DEMO ONLY branch, room, pool package, and event venue.",
  );
}

main()
  .catch((error: unknown) => {
    console.error(
      error instanceof Error
        ? error.message
        : "Could not run the local demo seed.",
    );
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
