import Link from "next/link";
import { Building2, LockKeyhole } from "lucide-react";
import { AdminConsole } from "@/components/admin/admin-console";
import { getAdminOverview } from "@/lib/admin-data";
import {
  accessibleBranchIds,
  canManageBranches,
  getCurrentUser,
  isStaffRole,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const metadata = {
  title: "Operations Console | Arden Villa",
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  const user = await getCurrentUser().catch(() => null);

  if (!user) {
    return (
      <main className="admin-entry">
        <section className="admin-entry-card">
          <span className="admin-entry-mark">
            <Building2 aria-hidden="true" />
          </span>
          <p className="admin-eyebrow">PRIVATE WORKSPACE</p>
          <h1>Operations console</h1>
          <p>
            Sign in with your Arden Villa team account to continue. A local
            PostgreSQL database is required for the console.
          </p>
          <Link className="admin-entry-link" href="/admin/sign-in">
            Go to team sign in <span aria-hidden="true">→</span>
          </Link>
          <Link className="admin-entry-back" href="/">
            Back to the public site
          </Link>
        </section>
      </main>
    );
  }

  if (!isStaffRole(user.role)) {
    return (
      <main className="admin-entry">
        <section className="admin-entry-card">
          <span className="admin-entry-mark">
            <LockKeyhole aria-hidden="true" />
          </span>
          <p className="admin-eyebrow">TEAM ACCESS</p>
          <h1>This area is for staff.</h1>
          <p>
            Your guest account is active, but it does not have access to
            operations data.
          </p>
          <Link className="admin-entry-link" href="/">
            Return to Arden Villa <span aria-hidden="true">→</span>
          </Link>
        </section>
      </main>
    );
  }

  const scope = accessibleBranchIds(user);
  const branchFilter = scope === null ? {} : { id: { in: scope } };
  const canManage = canManageBranches(user.role);
  const [overview, branches] = await Promise.all([
    getAdminOverview(user).catch(() => null),
    canManage
      ? prisma.branch
          .findMany({
            orderBy: [{ isActive: "desc" }, { name: "asc" }],
            include: {
              _count: {
                select: { rooms: true, reservations: true, staff: true },
              },
            },
          })
          .catch(() => [])
      : prisma.branch
          .findMany({
            where: branchFilter,
            orderBy: { name: "asc" },
            include: {
              _count: {
                select: { rooms: true, reservations: true, staff: true },
              },
            },
          })
          .catch(() => []),
  ]);

  return (
    <AdminConsole
      user={{
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
      }}
      overview={overview}
      branches={branches}
      hasBranchAccess={canManage}
    />
  );
}
