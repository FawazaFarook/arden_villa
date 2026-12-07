import { NextResponse } from "next/server";
import { z } from "zod";
import { canManageBranches, getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const branchSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .max(80),
  addressLine1: z.string().trim().min(3).max(200),
  addressLine2: z.string().trim().max(200).optional(),
  city: z.string().trim().min(2).max(100),
  district: z.string().trim().max(100).optional(),
  phone: z.string().trim().max(40).optional(),
  email: z
    .union([z.string().trim().email().max(254), z.literal("")])
    .optional(),
  timezone: z.string().trim().min(3).max(80).default("Asia/Colombo"),
  currency: z
    .string()
    .trim()
    .length(3)
    .transform((value) => value.toUpperCase())
    .default("LKR"),
});

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user || !canManageBranches(user.role))
      return NextResponse.json(
        { error: "Not authorized." },
        { status: user ? 403 : 401 },
      );

    const branches = await prisma.branch.findMany({
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      include: {
        _count: { select: { rooms: true, reservations: true, staff: true } },
      },
    });
    return NextResponse.json({ branches });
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

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || !canManageBranches(user.role))
      return NextResponse.json(
        { error: "Not authorized." },
        { status: user ? 403 : 401 },
      );

    const parsed = branchSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success)
      return NextResponse.json(
        { error: "Complete all required branch fields with valid values." },
        { status: 400 },
      );

    const branch = await prisma.branch.create({
      data: {
        ...parsed.data,
        addressLine2: parsed.data.addressLine2 || null,
        district: parsed.data.district || null,
        phone: parsed.data.phone || null,
        email: parsed.data.email || null,
        settings: { create: {} },
      },
      include: {
        _count: { select: { rooms: true, reservations: true, staff: true } },
      },
    });
    return NextResponse.json({ branch }, { status: 201 });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "A branch with that slug already exists." },
        { status: 409 },
      );
    }
    return NextResponse.json(
      {
        error:
          "The local database is unavailable. Check DATABASE_URL and start PostgreSQL.",
      },
      { status: 503 },
    );
  }
}
