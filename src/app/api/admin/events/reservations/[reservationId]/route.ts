import { Prisma } from "@prisma/client";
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
    status: z
      .enum(["QUOTED", "CONFIRMED", "CANCELLED", "COMPLETED"])
      .optional(),
    quotedPrice: z
      .union([z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/), z.literal("")])
      .optional(),
  })
  .refine((value) => Object.keys(value).length > 0);

export async function PATCH(
  request: Request,
  context: { params: Promise<{ reservationId: string }> },
) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to update event inquiries." },
      { status: 401 },
    );
  if (!canManageOperations(user.role))
    return NextResponse.json(
      { error: "You do not have permission to update event inquiries." },
      { status: 403 },
    );
  const { reservationId } = await context.params;
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      { error: "Enter a valid event status or quote." },
      { status: 400 },
    );

  try {
    const current = await prisma.eventReservation.findUnique({
      where: { id: reservationId },
      select: { branchId: true, status: true, quotedPrice: true },
    });
    if (!current)
      return NextResponse.json(
        { error: "Event inquiry not found." },
        { status: 404 },
      );
    if (!canAccessBranch(user, current.branchId))
      return NextResponse.json(
        { error: "This event is outside your branch access." },
        { status: 403 },
      );
    const allowed: Record<string, string[]> = {
      INQUIRY: ["QUOTED", "CANCELLED"],
      QUOTED: ["CONFIRMED", "CANCELLED"],
      CONFIRMED: ["COMPLETED", "CANCELLED"],
    };
    if (
      parsed.data.status &&
      !allowed[current.status]?.includes(parsed.data.status)
    )
      return NextResponse.json(
        { error: "This event cannot move to that status." },
        { status: 409 },
      );
    const quotedPrice =
      parsed.data.quotedPrice === undefined
        ? undefined
        : parsed.data.quotedPrice
          ? new Prisma.Decimal(parsed.data.quotedPrice)
          : null;
    if (quotedPrice?.lt(0))
      return NextResponse.json(
        { error: "The quote cannot be negative." },
        { status: 400 },
      );
    const nextStatus = parsed.data.status ?? current.status;
    const nextQuote =
      quotedPrice === undefined ? current.quotedPrice : quotedPrice;
    if (nextStatus === "CONFIRMED" && !nextQuote)
      return NextResponse.json(
        { error: "Add a quote before confirming this event." },
        { status: 400 },
      );
    await prisma.eventReservation.update({
      where: { id: reservationId },
      data: {
        ...(parsed.data.status ? { status: parsed.data.status } : {}),
        ...(quotedPrice !== undefined ? { quotedPrice } : {}),
      },
    });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: "The local database could not update this event." },
      { status: 503 },
    );
  }
}
