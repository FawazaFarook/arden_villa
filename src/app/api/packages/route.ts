import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const querySchema = z.object({
  branchId: z.string().min(1).max(64).optional(),
});

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const parsed = querySchema.safeParse({
    branchId: searchParams.get("branchId") ?? undefined,
  });
  if (!parsed.success)
    return NextResponse.json(
      { error: "Choose a valid branch." },
      { status: 400 },
    );

  try {
    const packages = await prisma.package.findMany({
      where: {
        isActive: true,
        branch: { isActive: true },
        ...(parsed.data.branchId ? { branchId: parsed.data.branchId } : {}),
      },
      orderBy: [{ branch: { name: "asc" } }, { name: "asc" }],
      include: {
        branch: { select: { id: true, name: true, currency: true } },
        inclusions: {
          orderBy: { sortOrder: "asc" },
          select: { id: true, description: true },
        },
      },
    });
    return NextResponse.json({
      packages: packages.map((item) => ({
        id: item.id,
        branchId: item.branchId,
        branch: item.branch,
        name: item.name,
        description: item.description,
        packageType: item.packageType,
        adultPrice: item.basePrice.toString(),
        childPrice: item.childPrice.toString(),
        capacity: item.capacity,
        operatingHours: item.operatingHours,
        imageUrl: item.imageUrl,
        startsAt: item.startsAt?.toISOString() ?? null,
        endsAt: item.endsAt?.toISOString() ?? null,
        inclusions: item.inclusions,
      })),
    });
  } catch {
    return NextResponse.json(
      { error: "The local database could not load day-out packages." },
      { status: 503 },
    );
  }
}
