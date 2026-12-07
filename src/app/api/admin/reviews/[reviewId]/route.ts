import { NextResponse } from "next/server";
import { z } from "zod";
import {
  canAccessBranch,
  canManageOperations,
  getCurrentUser,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const updateSchema = z
  .object({
    status: z.enum(["PUBLISHED", "HIDDEN"]),
    response: z.string().trim().max(2000).nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0);

export async function PATCH(
  request: Request,
  context: { params: Promise<{ reviewId: string }> },
) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to moderate reviews." },
      { status: 401 },
    );
  if (!canManageOperations(user.role))
    return NextResponse.json(
      { error: "You do not have permission to moderate reviews." },
      { status: 403 },
    );
  const { reviewId } = await context.params;
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      { error: "Choose a valid review status or response." },
      { status: 400 },
    );
  try {
    const review = await prisma.review.findUnique({
      where: { id: reviewId },
      select: { branchId: true },
    });
    if (!review)
      return NextResponse.json({ error: "Review not found." }, { status: 404 });
    if (!canAccessBranch(user, review.branchId))
      return NextResponse.json(
        { error: "This review is outside your branch access." },
        { status: 403 },
      );
    await prisma.review.update({
      where: { id: reviewId },
      data: {
        ...(parsed.data.status ? { status: parsed.data.status } : {}),
        ...(parsed.data.response !== undefined
          ? {
              response: parsed.data.response || null,
              respondedAt: parsed.data.response ? new Date() : null,
            }
          : {}),
      },
    });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: "The local database could not update this review." },
      { status: 503 },
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ reviewId: string }> },
) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to remove reviews." },
      { status: 401 },
    );
  if (!["SUPER_ADMIN", "ADMIN"].includes(user.role))
    return NextResponse.json(
      { error: "Only an administrator can remove a review." },
      { status: 403 },
    );
  const { reviewId } = await context.params;
  try {
    const review = await prisma.review.findUnique({
      where: { id: reviewId },
      select: { branchId: true },
    });
    if (!review)
      return NextResponse.json({ error: "Review not found." }, { status: 404 });
    if (!canAccessBranch(user, review.branchId))
      return NextResponse.json(
        { error: "This review is outside your branch access." },
        { status: 403 },
      );
    await prisma.review.delete({ where: { id: reviewId } });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: "The local database could not remove this review." },
      { status: 503 },
    );
  }
}
