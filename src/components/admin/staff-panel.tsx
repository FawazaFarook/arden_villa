"use client";

import { useState, type FormEvent } from "react";
import useSWR from "swr";
import { CircleHelp, Pencil, Plus, RefreshCw, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";

type Branch = { id: string; name: string };
type Assignment = {
  id: string;
  branchId: string;
  branchName: string;
  title: string | null;
  department: string | null;
};
type Staff = {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  role: string;
  status: string;
  assignments: Assignment[];
  createdAt: string;
};
type StaffData = { staff: Staff[]; branches: Branch[] };

const fetcher = async (url: string): Promise<StaffData> => {
  const response = await fetch(url);
  const result = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(result.error ?? "Staff records could not be loaded.");
  return result;
};

const departments = [
  ["ADMINISTRATION", "Administration"],
  ["RECEPTION", "Reception"],
  ["RESERVATIONS", "Reservations"],
  ["HOUSEKEEPING", "Housekeeping"],
  ["MAINTENANCE", "Maintenance"],
  ["FINANCE", "Finance"],
  ["POOL_MANAGEMENT", "Pool management"],
  ["EVENT_MANAGEMENT", "Event management"],
];
const roles = [
  ["BRANCH_MANAGER", "Branch manager"],
  ["RECEPTION", "Reception"],
  ["HOUSEKEEPING", "Housekeeping"],
  ["FINANCE", "Finance"],
];

function StaffForm({
  staff,
  branches,
  isSuperAdmin,
  pending,
  onCancel,
  onSubmit,
}: {
  staff: Staff | null;
  branches: Branch[];
  isSuperAdmin: boolean;
  pending: boolean;
  onCancel: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const assignment = staff?.assignments[0];
  return (
    <form
      className="admin-staff-form"
      key={staff?.id ?? "new-staff"}
      onSubmit={onSubmit}
    >
      <div className="admin-panel__heading">
        <div>
          <p className="admin-eyebrow">
            {staff ? "STAFF PROFILE" : "NEW TEAM ACCOUNT"}
          </p>
          <h3>{staff ? `Edit ${staff.fullName}` : "Create a staff account"}</h3>
        </div>
      </div>
      <div className="admin-staff-form__grid">
        <label>
          Full name
          <input
            name="fullName"
            autoComplete="name"
            minLength={2}
            maxLength={120}
            defaultValue={staff?.fullName ?? ""}
            required
          />
        </label>
        {!staff && (
          <label>
            Email address
            <input
              name="email"
              type="email"
              autoComplete="email"
              maxLength={254}
              required
            />
          </label>
        )}
        <label>
          Phone
          <input
            name="phone"
            type="tel"
            autoComplete="tel"
            maxLength={40}
            defaultValue={staff?.phone ?? ""}
          />
        </label>
        <label>
          Assigned role
          <select
            name="role"
            defaultValue={staff?.role ?? "HOUSEKEEPING"}
            required
          >
            {isSuperAdmin && <option value="ADMIN">Administrator</option>}
            {roles.map(([value, label]) => (
              <option value={value} key={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Branch
          <select
            name="branchId"
            defaultValue={assignment?.branchId ?? branches[0]?.id ?? ""}
            required
          >
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Department
          <select
            name="department"
            defaultValue={assignment?.department ?? "RECEPTION"}
            required
          >
            {departments.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Job title
          <input
            name="title"
            minLength={2}
            maxLength={100}
            defaultValue={assignment?.title ?? ""}
            required
          />
        </label>
        {staff && (
          <label>
            Account status
            <select name="status" defaultValue={staff.status}>
              <option value="ACTIVE">Active</option>
              <option value="SUSPENDED">Suspended</option>
            </select>
          </label>
        )}
        {!staff && (
          <label className="admin-staff-form__wide">
            Initial password
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              required
            />
            <small>
              At least 12 characters with a letter and a number. Share it with
              the staff member through a secure channel.
            </small>
          </label>
        )}
      </div>
      <div className="admin-form-actions">
        <Button type="button" variant="outline" onClick={onCancel}>
          Close
        </Button>
        <Button type="submit" disabled={pending || !branches.length}>
          {pending
            ? "Saving…"
            : staff
              ? "Save staff profile"
              : "Create staff account"}
        </Button>
      </div>
    </form>
  );
}

function titleCase(value: string) {
  return value
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

export function StaffPanel({
  canManage,
  isSuperAdmin,
}: {
  canManage: boolean;
  isSuperAdmin: boolean;
}) {
  const { data, error, isLoading, mutate } = useSWR<StaffData>(
    "/api/admin/staff",
    fetcher,
  );
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Staff | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function saveStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = {
      fullName: form.get("fullName"),
      phone: form.get("phone"),
      role: form.get("role"),
      branchId: form.get("branchId"),
      title: form.get("title"),
      department: form.get("department"),
      ...(editing
        ? { status: form.get("status") }
        : { email: form.get("email"), password: form.get("password") }),
    };
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(
        editing ? `/api/admin/staff/${editing.id}` : "/api/admin/staff",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(result.error ?? "Staff record could not be saved.");
      setMessage(
        editing
          ? "Staff profile updated."
          : "Staff account created. Share the initial password securely.",
      );
      setEditing(null);
      setShowForm(false);
      await mutate();
    } catch (caught) {
      setMessage(
        caught instanceof Error
          ? caught.message
          : "Staff record could not be saved.",
      );
    } finally {
      setPending(false);
    }
  }

  async function toggleStatus(staff: Staff) {
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/staff/${staff.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: staff.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE",
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(
          result.error ?? "Staff account status could not be changed.",
        );
      setMessage(
        `${staff.fullName} is now ${staff.status === "ACTIVE" ? "suspended" : "active"}.`,
      );
      await mutate();
    } catch (caught) {
      setMessage(
        caught instanceof Error
          ? caught.message
          : "Staff account status could not be changed.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      className="admin-panel admin-list-panel"
      aria-labelledby="staff-title"
    >
      <div className="admin-panel__heading admin-panel__heading--tools">
        <div>
          <p className="admin-eyebrow">PEOPLE & ACCESS</p>
          <h2 id="staff-title">Staff directory</h2>
          <p>
            Maintain staff accounts, branch assignments, departments and
            operational roles.
          </p>
        </div>
        {canManage && (
          <Button
            onClick={() => {
              setEditing(null);
              setShowForm((value) => !value);
              setMessage("");
            }}
          >
            <Plus data-icon="inline-start" />
            Add staff
          </Button>
        )}
      </div>
      {message && (
        <p className="admin-inline-notice" role="status">
          {message}
        </p>
      )}
      {(showForm || editing) && canManage && (
        <StaffForm
          staff={editing}
          branches={data?.branches ?? []}
          isSuperAdmin={isSuperAdmin}
          pending={pending}
          onCancel={() => {
            setShowForm(false);
            setEditing(null);
          }}
          onSubmit={saveStaff}
        />
      )}
      {error ? (
        <div className="admin-load-error" role="alert">
          <CircleHelp aria-hidden="true" />
          <span>{error.message}</span>
          <Button variant="outline" size="sm" onClick={() => mutate()}>
            <RefreshCw data-icon="inline-start" />
            Retry
          </Button>
        </div>
      ) : isLoading ? (
        <div className="admin-loading">Loading staff directory…</div>
      ) : data?.staff.length ? (
        <div className="admin-table-wrap">
          <table className="admin-table admin-staff-table">
            <thead>
              <tr>
                <th>STAFF</th>
                <th>BRANCH & DEPARTMENT</th>
                <th>ROLE</th>
                <th>STATUS</th>
                {canManage && <th>ACTIONS</th>}
              </tr>
            </thead>
            <tbody>
              {data.staff.map((staff) => (
                <tr key={staff.id}>
                  <td>
                    <strong>{staff.fullName}</strong>
                    <small>
                      {staff.email}
                      {staff.phone ? ` · ${staff.phone}` : ""}
                    </small>
                  </td>
                  <td>
                    <div className="admin-assignment-list">
                      {staff.assignments.map((assignment) => (
                        <span key={assignment.id}>
                          {assignment.branchName} ·{" "}
                          {assignment.department
                            ? titleCase(assignment.department)
                            : "Department not set"}
                          {assignment.title ? ` · ${assignment.title}` : ""}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td>{titleCase(staff.role)}</td>
                  <td>
                    <span
                      className={`admin-status ${staff.status === "ACTIVE" ? "admin-status--confirmed" : "admin-status--cancelled"}`}
                    >
                      {staff.status}
                    </span>
                  </td>
                  {canManage && (
                    <td>
                      <div className="admin-row-actions">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setEditing(staff);
                            setShowForm(false);
                            setMessage("");
                          }}
                        >
                          <Pencil data-icon="inline-start" />
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={pending}
                          onClick={() => toggleStatus(staff)}
                        >
                          {staff.status === "ACTIVE" ? "Suspend" : "Activate"}
                        </Button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="admin-empty-state">
          <span>
            <UsersRound aria-hidden="true" />
          </span>
          <strong>No staff accounts recorded</strong>
          <p>
            Create a branch-assigned staff account to give the team access to
            villa operations.
          </p>
        </div>
      )}
      <p className="admin-list-footnote">
        Staff account passwords are hashed before storage. Use a unique initial
        password and share it through a secure channel.
      </p>
    </section>
  );
}
