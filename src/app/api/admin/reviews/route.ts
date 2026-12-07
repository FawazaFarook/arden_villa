import { NextResponse } from "next/server";
import { z } from "zod";
import {
  accessibleBranchIds,
  canManageOperations,
  getCurrentUser,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to moderate reviews." },
      { status: 401 },
    );
  if (!canManageOperations(user.role) && user.role !== "FINANCE")
    return NextResponse.json(
      { error: "You do not have permission to moderate reviews." },
      { status: 403 },
    );
  const branchIds = accessibleBranchIds(user);
  const where = branchIds === null ? {} : { branchId: { in: branchIds } };
  try {
    const [reviews, branches, publishedStats] = await Promise.all([
      prisma.review.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: 200,
        include: {
          guest: { select: { fullName: true, email: true } },
          branch: { select: { name: true } },
          reservation: {
            select: { bookingReference: true, checkIn: true, checkOut: true },
          },
        },
      }),
      prisma.branch.findMany({
        where: {
          ...(branchIds === null ? {} : { id: { in: branchIds } }),
          isActive: true,
        },
        orderBy: { name: "asc" },
        select: { id: true, name: true },
      }),
      prisma.review.aggregate({
        where: { ...where, status: "PUBLISHED" },
        _avg: { rating: true },
        _count: { _all: true },
      }),
    ]);
    const average =
      publishedStats._avg.rating === null
        ? null
        : Math.round(publishedStats._avg.rating * 10) / 10;
    return NextResponse.json({
      reviews,
      branches,
      average,
      publishedCount: publishedStats._count._all,
    });
  } catch {
    return NextResponse.json(
      { error: "The local database could not load reviews." },
      { status: 503 },
    );
  }
}
