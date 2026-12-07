"use client";

import { useState } from "react";
import { HousekeepingPanel } from "@/components/admin/housekeeping-panel";
import { MaintenancePanel } from "@/components/admin/maintenance-panel";
import { StaffPanel } from "@/components/admin/staff-panel";

type OperationsView = "housekeeping" | "maintenance" | "staff";

export function OperationsPanel({ role }: { role: string }) {
  const [view, setView] = useState<OperationsView>("housekeeping");
  const canManageWork = [
    "SUPER_ADMIN",
    "ADMIN",
    "BRANCH_MANAGER",
    "RECEPTION",
    "HOUSEKEEPING",
  ].includes(role);
  const canManageStaff = ["SUPER_ADMIN", "ADMIN"].includes(role);

  return (
    <div className="operations-workspace">
      <div className="admin-page-heading">
        <div>
          <p className="admin-eyebrow">TEAM & PROPERTY CARE</p>
          <h1>People and operations.</h1>
          <p>
            Coordinate shifts, room turns and repair work across your branch
            access.
          </p>
        </div>
      </div>
      <nav
        className="admin-operation-tabs"
        aria-label="Staff and property operations"
      >
        <button
          type="button"
          aria-pressed={view === "housekeeping"}
          onClick={() => setView("housekeeping")}
        >
          Housekeeping
        </button>
        <button
          type="button"
          aria-pressed={view === "maintenance"}
          onClick={() => setView("maintenance")}
        >
          Maintenance
        </button>
        {canManageStaff && (
          <button
            type="button"
            aria-pressed={view === "staff"}
            onClick={() => setView("staff")}
          >
            Staff directory
          </button>
        )}
      </nav>
      {view === "housekeeping" ? (
        <HousekeepingPanel canManage={canManageWork} />
      ) : view === "maintenance" ? (
        <MaintenancePanel canManage={canManageWork} />
      ) : (
        <StaffPanel
          canManage={canManageStaff}
          isSuperAdmin={role === "SUPER_ADMIN"}
        />
      )}
    </div>
  );
}
