import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const updateSchema = z.object({
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().max(120).optional(),
  content: z.string().trim().min(10).max(2000),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ reviewId: string }> },
) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to update your review." },
      { status: 401 },
    );
  if (user.role !== "CUSTOMER")
    return NextResponse.json(
      { error: "Only guest accounts can edit reviews." },
      { status: 403 },
    );
  const { reviewId } = await context.params;
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      {
        error: "Add a rating from 1–5 and a review of at least 10 characters.",
      },
      { status: 400 },
    );
  try {
    const updated = await prisma.review.updateMany({
      where: { id: reviewId, guestId: user.id, status: "PENDING" },
      data: {
        rating: parsed.data.rating,
        title: parsed.data.title || null,
        content: parsed.data.content,
      },
    });
    if (!updated.count)
      return NextResponse.json(
        { error: "Only your pending reviews can be edited." },
        { status: 404 },
      );
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: "The local database could not update this review." },
      { status: 503 },
    );
  }
}
