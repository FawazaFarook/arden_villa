"use client";

import { Archive, ShieldCheck } from "lucide-react";
import Link from "next/link";

export function BackupPanel({ canBackup }: { canBackup: boolean }) {
  return (
    <section
      className="admin-panel admin-backup-panel"
      aria-labelledby="backup-title"
    >
      <span className="admin-backup-icon">
        <Archive aria-hidden="true" />
      </span>
      <div>
        <p className="admin-eyebrow">LOCAL DATA CONTROL</p>
        <h2 id="backup-title">Create a full backup</h2>
        <p>
          Download a JSON snapshot of operational records, bookings, payments,
          expenses, reviews, inventory and branch setup. The export omits
          password hashes, sessions and authentication secrets.
        </p>
        {canBackup ? (
          <Link className="admin-backup-button" href="/api/admin/backup">
            Download backup
          </Link>
        ) : (
          <p className="admin-inline-notice" role="status">
            Only a super administrator can export a full-system backup.
          </p>
        )}
        <div className="admin-backup-note">
          <ShieldCheck aria-hidden="true" />
          <span>
            Keep downloaded backups in an encrypted, access-controlled location.
            They contain guest and financial information.
          </span>
        </div>
      </div>
    </section>
  );
}
