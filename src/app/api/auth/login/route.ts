import { compare } from "bcryptjs";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createSession,
  newSessionCookieOptions,
  SESSION_COOKIE,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const DUMMY_PASSWORD_HASH =
  "$2b$12$os1qWIieZihl1ls43OnH0uP24RiuskuNIF..xmkFpYRMiPkf7eGMa";

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .max(254)
    .transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(128),
});

export async function POST(request: Request) {
  const parsed = loginSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      { error: "Enter a valid email and password." },
      { status: 400 },
    );

  try {
    const user = await prisma.user.findUnique({
      where: { email: parsed.data.email },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        status: true,
        passwordHash: true,
        failedLoginAttempts: true,
        lockedUntil: true,
      },
    });

    const passwordMatches = await compare(
      parsed.data.password,
      user?.passwordHash ?? DUMMY_PASSWORD_HASH,
    );
    const accountLocked = Boolean(
      user?.lockedUntil && user.lockedUntil > new Date(),
    );

    if (
      !user ||
      !passwordMatches ||
      user.status !== "ACTIVE" ||
      accountLocked
    ) {
      if (
        user &&
        user.status === "ACTIVE" &&
        !accountLocked &&
        !passwordMatches
      ) {
        const attempts = user.failedLoginAttempts + 1;
        await prisma.user.update({
          where: { id: user.id },
          data: {
            failedLoginAttempts: { increment: 1 },
            ...(attempts >= 10
              ? { lockedUntil: new Date(Date.now() + 15 * 60 * 1000) }
              : {}),
          },
        });
      }
      return NextResponse.json(
        { error: "Email or password is incorrect." },
        { status: 401 },
      );
    }

    const token = await createSession(user.id);
    await prisma.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: 0, lockedUntil: null },
    });
    const response = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
      },
    });
    response.cookies.set(SESSION_COOKIE, token, newSessionCookieOptions());
    return response;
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
