import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const profileSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  phone: z.string().trim().max(40).optional(),
  marketingConsent: z.boolean(),
});

export async function PATCH(request: Request) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to update your account." },
      { status: 401 },
    );
  if (user.role !== "CUSTOMER")
    return NextResponse.json(
      { error: "This account cannot edit guest details." },
      { status: 403 },
    );

  const parsed = profileSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return NextResponse.json(
      { error: "Enter a valid name and phone number." },
      { status: 400 },
    );

  try {
    const phone = parsed.data.phone?.trim() || null;
    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: { fullName: parsed.data.fullName, phone },
      }),
      prisma.guestProfile.upsert({
        where: { userId: user.id },
        create: {
          userId: user.id,
          marketingConsent: parsed.data.marketingConsent,
        },
        update: { marketingConsent: parsed.data.marketingConsent },
      }),
    ]);
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: "The local database could not save your account details." },
      { status: 503 },
    );
  }
}
