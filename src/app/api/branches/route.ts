import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const branches = await prisma.branch.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        slug: true,
        addressLine1: true,
        city: true,
        district: true,
        country: true,
        timezone: true,
        currency: true,
      },
    });
    return NextResponse.json(
      { branches },
      {
        headers: {
          "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
        },
      },
    );
  } catch {
    return NextResponse.json(
      {
        error:
          "Branch information is unavailable until the local database is configured.",
      },
      { status: 503 },
    );
  }
}
