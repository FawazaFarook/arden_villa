"use client";

import { useState } from "react";
import { BackupPanel } from "@/components/admin/backup-panel";
import { ExpensesPanel } from "@/components/admin/expenses-panel";
import { ReportsPanel } from "@/components/admin/reports-panel";
import { ReviewModerationPanel } from "@/components/admin/review-moderation-panel";

type InsightsView = "expenses" | "reviews" | "reports" | "backup";

export function InsightsPanel({ role }: { role: string }) {
  const [view, setView] = useState<InsightsView>("expenses");
  const canManageExpenses = [
    "SUPER_ADMIN",
    "ADMIN",
    "BRANCH_MANAGER",
    "FINANCE",
  ].includes(role);
  const canApproveExpenses = [
    "SUPER_ADMIN",
    "ADMIN",
    "FINANCE",
    "BRANCH_MANAGER",
  ].includes(role);
  const canModerateReviews = [
    "SUPER_ADMIN",
    "ADMIN",
    "BRANCH_MANAGER",
    "RECEPTION",
  ].includes(role);
  return (
    <div className="insights-workspace">
      <nav
        className="admin-operation-tabs"
        aria-label="Finance, reviews and reports"
      >
        <button
          type="button"
          aria-pressed={view === "expenses"}
          onClick={() => setView("expenses")}
        >
          Expenses
        </button>
        <button
          type="button"
          aria-pressed={view === "reviews"}
          onClick={() => setView("reviews")}
        >
          Reviews
        </button>
        <button
          type="button"
          aria-pressed={view === "reports"}
          onClick={() => setView("reports")}
        >
          Reports
        </button>
        <button
          type="button"
          aria-pressed={view === "backup"}
          onClick={() => setView("backup")}
        >
          Backup
        </button>
      </nav>
      {view === "expenses" ? (
        <ExpensesPanel
          canManage={canManageExpenses}
          canApprove={canApproveExpenses}
        />
      ) : view === "reviews" ? (
        <ReviewModerationPanel
          canManage={canModerateReviews}
          canDelete={["SUPER_ADMIN", "ADMIN"].includes(role)}
        />
      ) : view === "reports" ? (
        <ReportsPanel />
      ) : (
        <BackupPanel canBackup={role === "SUPER_ADMIN"} />
      )}
    </div>
  );
}
