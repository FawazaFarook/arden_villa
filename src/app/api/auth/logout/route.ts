import { NextResponse } from "next/server";
import {
  hashSessionToken,
  newSessionCookieOptions,
  SESSION_COOKIE,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  const token = request.headers
    .get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE}=`))
    ?.slice(SESSION_COOKIE.length + 1);

  if (token) {
    await prisma.session
      .deleteMany({
        where: { tokenHash: hashSessionToken(decodeURIComponent(token)) },
      })
      .catch(() => undefined);
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, "", {
    ...newSessionCookieOptions(),
    maxAge: 0,
  });
  return response;
}
