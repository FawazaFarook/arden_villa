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
    const venues = await prisma.eventVenue.findMany({
      where: {
        isActive: true,
        branch: { isActive: true },
        ...(parsed.data.branchId ? { branchId: parsed.data.branchId } : {}),
      },
      orderBy: [{ branch: { name: "asc" } }, { name: "asc" }],
      include: { branch: { select: { id: true, name: true, currency: true } } },
    });
    return NextResponse.json({
      venues: venues.map((venue) => ({
        id: venue.id,
        branchId: venue.branchId,
        branch: venue.branch,
        name: venue.name,
        description: venue.description,
        capacity: venue.capacity,
        hourlyRate: venue.hourlyRate?.toString() ?? null,
        halfDayRate: venue.halfDayRate?.toString() ?? null,
        fullDayRate: venue.fullDayRate?.toString() ?? null,
      })),
    });
  } catch {
    return NextResponse.json(
      { error: "The local database could not load event venues." },
      { status: 503 },
    );
  }
}
