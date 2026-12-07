import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";

export const SESSION_COOKIE = "arden_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

export function hashSessionToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);

  await prisma.session.create({
    data: { userId, tokenHash: hashSessionToken(token), expiresAt },
  });

  return token;
}

export async function getCurrentUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    include: {
      user: {
        include: {
          staffAssignments: { select: { branchId: true } },
          permissions: { include: { permission: { select: { key: true } } } },
        },
      },
    },
  });

  if (
    !session ||
    session.expiresAt <= new Date() ||
    session.user.status !== "ACTIVE"
  )
    return null;
  return session.user;
}

export function isStaffRole(role: string) {
  return role !== "CUSTOMER";
}

export function canManageBranches(role: string) {
  return role === "SUPER_ADMIN" || role === "ADMIN";
}

export function accessibleBranchIds(user: {
  role: string;
  staffAssignments: Array<{ branchId: string }>;
}) {
  if (user.role === "SUPER_ADMIN" || user.role === "ADMIN") return null;
  return user.staffAssignments.map((assignment) => assignment.branchId);
}

export function canAccessBranch(
  user: { role: string; staffAssignments: Array<{ branchId: string }> },
  branchId: string,
) {
  const branchIds = accessibleBranchIds(user);
  return branchIds === null || branchIds.includes(branchId);
}

export function canManageOperations(role: string) {
  return ["SUPER_ADMIN", "ADMIN", "BRANCH_MANAGER", "RECEPTION"].includes(role);
}

export function newSessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  };
}
