import "dotenv/config";
import { hash } from "bcryptjs";
import { prisma } from "../src/lib/prisma";

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const fullName = process.env.ADMIN_NAME?.trim();

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Set a valid ADMIN_EMAIL in the current local process.");
  }
  if (!password || password.length < 12 || password.length > 128) {
    throw new Error(
      "Set an ADMIN_PASSWORD between 12 and 128 characters in the current local process.",
    );
  }
  if (!fullName || fullName.length < 2 || fullName.length > 120) {
    throw new Error(
      "Set an ADMIN_NAME between 2 and 120 characters in the current local process.",
    );
  }

  const existingAdministrator = await prisma.user.findFirst({
    where: { role: "SUPER_ADMIN" },
    select: { id: true },
  });
  if (existingAdministrator)
    throw new Error(
      "A SUPER_ADMIN already exists. The bootstrap script only creates the first one.",
    );

  const passwordHash = await hash(password, 12);
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      fullName,
      role: "SUPER_ADMIN",
      status: "ACTIVE",
    },
    select: { id: true, email: true },
  });
  console.info(`Created the first administrator account for ${user.email}.`);
}

main()
  .catch((error: unknown) => {
    console.error(
      error instanceof Error
        ? error.message
        : "Could not create the administrator account.",
    );
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
