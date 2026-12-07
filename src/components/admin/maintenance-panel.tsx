"use client";

import { useState, type FormEvent } from "react";
import useSWR from "swr";
import { CircleHelp, Hammer, Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

type Branch = { id: string; name: string };
type Room = {
  id: string;
  branchId: string;
  roomNumber: string;
  status: string;
  branch: { name: string };
  category: { name: string };
};
type Staff = {
  id: string;
  fullName: string;
  role: string;
  branchIds: string[];
};
type RequestRecord = {
  id: string;
  branchId: string;
  roomId: string | null;
  assignedToId: string | null;
  title: string;
  description: string;
  status: string;
  priority: string;
  maintenanceCost: string;
  repairDetails: string | null;
  imageUrl: string;
  reportedAt: string;
  resolvedAt: string | null;
  branch: { name: string; currency: string };
  room: {
    id: string;
    roomNumber: string;
    name: string | null;
    status: string;
    category: { name: string };
  } | null;
  reportedBy: { fullName: string };
  assignedTo: { id: string; fullName: string } | null;
};
type Data = {
  requests: RequestRecord[];
  branches: Branch[];
  rooms: Room[];
  staff: Staff[];
};

const fetcher = async (url: string): Promise<Data> => {
  const response = await fetch(url);
  const result = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(result.error ?? "Maintenance records could not be loaded.");
  return result;
};

function dateTime(value: string | null) {
  return value
    ? new Intl.DateTimeFormat("en-LK", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Colombo",
      }).format(new Date(value))
    : "Open";
}

function titleCase(value: string) {
  return value
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function MaintenanceCard({
  item,
  staff,
  canManage,
  pending,
  onUpdate,
}: {
  item: RequestRecord;
  staff: Staff[];
  canManage: boolean;
  pending: boolean;
  onUpdate: (id: string, body: Record<string, unknown>) => Promise<void>;
}) {
  const [showDetails, setShowDetails] = useState(false);
  const [message, setMessage] = useState("");

  async function update(body: Record<string, unknown>) {
    setMessage("");
    try {
      await onUpdate(item.id, body);
      setMessage("Updated");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not update maintenance request.",
      );
    }
  }

  function saveDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void update({
      maintenanceCost: form.get("maintenanceCost"),
      repairDetails: form.get("repairDetails"),
      imageUrl: form.get("imageUrl"),
    });
    setShowDetails(false);
  }

  return (
    <article className="admin-operation-card">
      <div>
        <div className="admin-operation-card__heading">
          <strong>{item.title}</strong>
          <span
            className={`admin-status admin-status--${item.status.toLowerCase()}`}
          >
            {titleCase(item.status)}
          </span>
          <span
            className={`admin-status admin-status--${item.priority.toLowerCase()}`}
          >
            {item.priority}
          </span>
        </div>
        <div className="admin-operation-card__details">
          <span>{item.branch.name}</span>
          {item.room && (
            <span>
              {item.room.category.name} ·{" "}
              {item.room.name || item.room.roomNumber} · room{" "}
              {item.room.status.toLowerCase()}
            </span>
          )}
          <span>Reported by {item.reportedBy.fullName}</span>
          <span>Assigned {item.assignedTo?.fullName ?? "Unassigned"}</span>
          <span>Reported {dateTime(item.reportedAt)}</span>
          {item.resolvedAt && <span>Closed {dateTime(item.resolvedAt)}</span>}
        </div>
        <p className="admin-operation-card__notes">{item.description}</p>
        {item.repairDetails && (
          <p className="admin-operation-card__notes">
            <strong>Repair:</strong> {item.repairDetails}
          </p>
        )}
        {item.maintenanceCost && (
          <p className="admin-operation-card__notes">
            <strong>Recorded cost:</strong>{" "}
            {new Intl.NumberFormat("en-LK", {
              style: "currency",
              currency: item.branch.currency,
              maximumFractionDigits: 2,
            }).format(Number(item.maintenanceCost))}
          </p>
        )}
        {item.imageUrl && (
          <a
            className="admin-maintenance-evidence"
            href={item.imageUrl}
            target="_blank"
            rel="noreferrer"
          >
            Open supporting image
          </a>
        )}
        {showDetails && canManage && (
          <form
            className="admin-maintenance-details-form"
            onSubmit={saveDetails}
          >
            <label>
              Cost (LKR)
              <input
                name="maintenanceCost"
                type="number"
                min="0"
                step="0.01"
                defaultValue={item.maintenanceCost}
              />
            </label>
            <label>
              Repair details
              <textarea
                name="repairDetails"
                rows={2}
                maxLength={2000}
                defaultValue={item.repairDetails ?? ""}
              />
            </label>
            <label>
              Supporting image URL
              <input
                name="imageUrl"
                type="url"
                maxLength={2048}
                defaultValue={item.imageUrl}
              />
            </label>
            <div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowDetails(false)}
              >
                Close
              </Button>
              <Button type="submit" size="sm" disabled={pending}>
                Save details
              </Button>
            </div>
          </form>
        )}
      </div>
      <div className="admin-operation-card__actions">
        {canManage && (
          <select
            aria-label={`Assign ${item.title}`}
            disabled={pending}
            value={item.assignedToId ?? ""}
            onChange={(event) =>
              void update({
                assignedToId: event.target.value || null,
                ...(event.target.value
                  ? {
                      status:
                        item.status === "REPORTED" ||
                        item.status === "SCHEDULED"
                          ? "ASSIGNED"
                          : item.status,
                    }
                  : {}),
              })
            }
          >
            <option value="">Unassigned</option>
            {staff
              .filter(
                (person) =>
                  person.branchIds.includes(item.branchId) ||
                  ["ADMIN", "SUPER_ADMIN"].includes(person.role),
              )
              .map((person) => (
                <option value={person.id} key={person.id}>
                  {person.fullName}
                </option>
              ))}
          </select>
        )}
        {["REPORTED", "SCHEDULED"].includes(item.status) && (
          <Button
            size="sm"
            disabled={pending}
            onClick={() =>
              void update({
                status: item.assignedToId ? "IN_PROGRESS" : "ASSIGNED",
              })
            }
          >
            {item.assignedToId ? "Start work" : "Assign"}
          </Button>
        )}
        {["ASSIGNED", "WAITING_FOR_PARTS"].includes(item.status) && (
          <Button
            size="sm"
            disabled={pending}
            onClick={() => void update({ status: "IN_PROGRESS" })}
          >
            Start work
          </Button>
        )}
        {["ASSIGNED", "IN_PROGRESS"].includes(item.status) && (
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() => void update({ status: "WAITING_FOR_PARTS" })}
          >
            Waiting for parts
          </Button>
        )}
        {["IN_PROGRESS", "WAITING_FOR_PARTS"].includes(item.status) && (
          <Button
            size="sm"
            disabled={pending}
            onClick={() => void update({ status: "RESOLVED" })}
          >
            Resolve
          </Button>
        )}
        {!["RESOLVED", "CANCELLED"].includes(item.status) && (
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() => void update({ status: "CANCELLED" })}
          >
            Cancel
          </Button>
        )}
        {canManage && !["RESOLVED", "CANCELLED"].includes(item.status) && (
          <Button
            variant="ghost"
            size="sm"
            disabled={pending}
            onClick={() => setShowDetails((value) => !value)}
          >
            Repair details
          </Button>
        )}
        {message && (
          <small className="admin-event-row__message" role="status">
            {message}
          </small>
        )}
      </div>
    </article>
  );
}

export function MaintenancePanel({ canManage }: { canManage: boolean }) {
  const { data, error, isLoading, mutate } = useSWR<Data>(
    "/api/admin/maintenance",
    fetcher,
  );
  const [showForm, setShowForm] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function createRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/maintenance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branchId: form.get("branchId"),
          roomId: form.get("roomId"),
          assignedToId: form.get("assignedToId"),
          title: form.get("title"),
          description: form.get("description"),
          priority: form.get("priority"),
          maintenanceCost: form.get("maintenanceCost"),
          repairDetails: form.get("repairDetails"),
          imageUrl: form.get("imageUrl"),
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(
          result.error ?? "Maintenance request could not be saved.",
        );
      setMessage(
        "Maintenance request recorded. The selected room is blocked from new bookings.",
      );
      setShowForm(false);
      await mutate();
    } catch (caught) {
      setMessage(
        caught instanceof Error
          ? caught.message
          : "Maintenance request could not be saved.",
      );
    } finally {
      setPending(false);
    }
  }

  async function updateRequest(id: string, body: Record<string, unknown>) {
    const response = await fetch(`/api/admin/maintenance/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok)
      throw new Error(
        result.error ?? "Maintenance request could not be updated.",
      );
    await mutate();
  }

  return (
    <section
      className="admin-panel admin-list-panel"
      aria-labelledby="maintenance-title"
    >
      <div className="admin-panel__heading admin-panel__heading--tools">
        <div>
          <p className="admin-eyebrow">PROPERTY CARE</p>
          <h2 id="maintenance-title">Room maintenance</h2>
          <p>
            Track reported issues, assignments, repair costs and room readiness.
          </p>
        </div>
        {canManage && (
          <Button
            onClick={() => {
              setShowForm((value) => !value);
              setMessage("");
            }}
          >
            <Plus data-icon="inline-start" />
            Report issue
          </Button>
        )}
      </div>
      {message && (
        <p className="admin-inline-notice" role="status">
          {message}
        </p>
      )}
      {showForm && canManage && (
        <form className="admin-operation-form" onSubmit={createRequest}>
          <div className="admin-panel__heading">
            <div>
              <p className="admin-eyebrow">MAINTENANCE LOG</p>
              <h3>Report an issue</h3>
            </div>
          </div>
          <div className="admin-operation-form__grid">
            <label>
              Branch
              <select
                name="branchId"
                defaultValue={data?.branches[0]?.id ?? ""}
                required
              >
                {data?.branches.map((branch) => (
                  <option value={branch.id} key={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Room
              <select name="roomId" defaultValue="">
                <option value="">Property-level issue</option>
                {data?.rooms.map((room) => (
                  <option value={room.id} key={room.id}>
                    {room.branch.name} · {room.category.name} ·{" "}
                    {room.roomNumber}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Assign to
              <select name="assignedToId" defaultValue="">
                <option value="">Unassigned</option>
                {data?.staff.map((person) => (
                  <option value={person.id} key={person.id}>
                    {person.fullName} · {person.role.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Issue title
              <input
                name="title"
                minLength={2}
                maxLength={140}
                placeholder="Leaking tap, pool pump…"
                required
              />
            </label>
            <label>
              Priority
              <select name="priority" defaultValue="NORMAL">
                <option value="LOW">Low</option>
                <option value="NORMAL">Normal</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </select>
            </label>
            <label>
              Estimated cost (LKR)
              <input name="maintenanceCost" type="number" min="0" step="0.01" />
            </label>
            <label className="admin-operation-form__wide">
              Issue description
              <textarea name="description" rows={3} maxLength={2000} required />
            </label>
            <label>
              Repair details
              <textarea name="repairDetails" rows={2} maxLength={2000} />
            </label>
            <label>
              Supporting image URL
              <input name="imageUrl" type="url" maxLength={2048} />
            </label>
          </div>
          <div className="admin-form-actions">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowForm(false)}
            >
              Close
            </Button>
            <Button type="submit" disabled={pending || !data?.branches.length}>
              {pending ? "Saving…" : "Save request"}
            </Button>
          </div>
        </form>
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
        <div className="admin-loading">Loading maintenance requests…</div>
      ) : data?.requests.length ? (
        <div className="admin-operation-card-list">
          {data.requests.map((item) => (
            <MaintenanceCard
              key={item.id}
              item={item}
              staff={data.staff}
              canManage={canManage}
              pending={pending}
              onUpdate={updateRequest}
            />
          ))}
        </div>
      ) : (
        <div className="admin-empty-state">
          <span>
            <Hammer aria-hidden="true" />
          </span>
          <strong>No maintenance requests</strong>
          <p>New issues and repair work will appear here.</p>
        </div>
      )}
      <p className="admin-list-footnote">
        Rooms on an open maintenance request are removed from public
        availability. They return to inventory after all open repair and
        housekeeping work is complete.
      </p>
    </section>
  );
}
