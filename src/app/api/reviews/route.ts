import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const reviewSchema = z.object({
  reservationId: z.string().min(1).max(64),
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().max(120).optional(),
  content: z.string().trim().min(10).max(2000),
});

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const branchId = searchParams.get("branchId");
  if (branchId && (branchId.length > 64 || !/^[a-zA-Z0-9_-]+$/.test(branchId)))
    return NextResponse.json(
      { error: "Choose a valid branch." },
      { status: 400 },
    );
  try {
    const where = {
      status: "PUBLISHED" as const,
      ...(branchId ? { branchId } : {}),
    };
    const [reviews, aggregate] = await Promise.all([
      prisma.review.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: 30,
        include: {
          branch: { select: { name: true } },
          guest: { select: { fullName: true } },
        },
      }),
      prisma.review.aggregate({
        where,
        _avg: { rating: true },
        _count: { _all: true },
      }),
    ]);
    const average =
      aggregate._avg.rating === null
        ? null
        : Math.round(aggregate._avg.rating * 10) / 10;
    return NextResponse.json({
      average,
      count: aggregate._count._all,
      reviews: reviews.map((review) => ({
        rating: review.rating,
        title: review.title,
        content: review.content,
        response: review.response,
        createdAt: review.createdAt,
        branch: review.branch.name,
        guestName: review.guest.fullName.split(" ")[0],
      })),
    });
  } catch {
    return NextResponse.json(
      { error: "Reviews are temporarily unavailable." },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to write a stay review." },
      { status: 401 },
    );
  if (user.role !== "CUSTOMER")
    return NextResponse.json(
      { error: "Only guest accounts can submit stay reviews." },
      { status: 403 },
    );
  const parsed = reviewSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      {
        error: "Add a rating from 1–5 and a review of at least 10 characters.",
      },
      { status: 400 },
    );
  try {
    const reservation = await prisma.reservation.findFirst({
      where: {
        id: parsed.data.reservationId,
        guestId: user.id,
        status: "CHECKED_OUT",
      },
      select: { id: true, branchId: true },
    });
    if (!reservation)
      return NextResponse.json(
        { error: "Only a completed stay on your account can be reviewed." },
        { status: 403 },
      );
    const review = await prisma.review.create({
      data: {
        reservationId: reservation.id,
        branchId: reservation.branchId,
        guestId: user.id,
        rating: parsed.data.rating,
        title: parsed.data.title || null,
        content: parsed.data.content,
        status: "PENDING",
      },
      select: { id: true, status: true },
    });
    return NextResponse.json({ review }, { status: 201 });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    )
      return NextResponse.json(
        { error: "A review for this stay has already been submitted." },
        { status: 409 },
      );
    return NextResponse.json(
      { error: "The local database could not save this review." },
      { status: 503 },
    );
  }
}
