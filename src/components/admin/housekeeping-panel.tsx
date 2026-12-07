"use client";

import { useState, type FormEvent } from "react";
import useSWR from "swr";
import { BedDouble, CircleHelp, Plus, RefreshCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

type Branch = { id: string; name: string };
type Room = {
  id: string;
  branchId: string;
  roomNumber: string;
  name: string | null;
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
type Task = {
  id: string;
  branchId: string;
  roomId: string | null;
  assignedToId: string | null;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  dueAt: string | null;
  startedAt: string | null;
  inspectedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  branch: { name: string };
  room: {
    roomNumber: string;
    name: string | null;
    status: string;
    category: { name: string };
  } | null;
  assignedTo: { id: string; fullName: string; role: string } | null;
};
type Data = {
  tasks: Task[];
  branches: Branch[];
  rooms: Room[];
  staff: Staff[];
};

const fetcher = async (url: string): Promise<Data> => {
  const response = await fetch(url);
  const result = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(
      result.error ?? "Housekeeping records could not be loaded.",
    );
  return result;
};

function dateTime(value: string | null) {
  return value
    ? new Intl.DateTimeFormat("en-LK", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Colombo",
      }).format(new Date(value))
    : "Not started";
}

function statusLabel(value: string) {
  return (
    (
      {
        QUEUED: "Pending",
        IN_PROGRESS: "In progress",
        INSPECTED: "Inspection required",
        COMPLETE: "Completed",
        SKIPPED: "Skipped",
      } as Record<string, string>
    )[value] ?? value.replaceAll("_", " ")
  );
}

export function HousekeepingPanel({ canManage }: { canManage: boolean }) {
  const { data, error, isLoading, mutate } = useSWR<Data>(
    "/api/admin/housekeeping",
    fetcher,
  );
  const [showForm, setShowForm] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const dueAtValue = String(form.get("dueAt") ?? "");
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/housekeeping", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branchId: form.get("branchId"),
          roomId: form.get("roomId"),
          assignedToId: form.get("assignedToId"),
          title: form.get("title"),
          description: form.get("description"),
          priority: form.get("priority"),
          dueAt: dueAtValue ? new Date(dueAtValue).toISOString() : "",
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(
          result.error ?? "Housekeeping task could not be created.",
        );
      setMessage("Housekeeping task created.");
      setShowForm(false);
      await mutate();
    } catch (caught) {
      setMessage(
        caught instanceof Error
          ? caught.message
          : "Housekeeping task could not be created.",
      );
    } finally {
      setPending(false);
    }
  }

  async function updateTask(task: Task, body: Record<string, unknown>) {
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/housekeeping/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(
          result.error ?? "Housekeeping task could not be updated.",
        );
      setMessage(`“${task.title}” updated.`);
      await mutate();
    } catch (caught) {
      setMessage(
        caught instanceof Error
          ? caught.message
          : "Housekeeping task could not be updated.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      className="admin-panel admin-list-panel"
      aria-labelledby="housekeeping-title"
    >
      <div className="admin-panel__heading admin-panel__heading--tools">
        <div>
          <p className="admin-eyebrow">ROOM CARE & TURNOVER</p>
          <h2 id="housekeeping-title">Housekeeping</h2>
          <p>
            Assign room turns, follow task progress, and return inspected rooms
            to inventory.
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
            New task
          </Button>
        )}
      </div>
      {message && (
        <p className="admin-inline-notice" role="status">
          {message}
        </p>
      )}
      {showForm && canManage && (
        <form className="admin-operation-form" onSubmit={createTask}>
          <div className="admin-panel__heading">
            <div>
              <p className="admin-eyebrow">TASK ASSIGNMENT</p>
              <h3>Create housekeeping task</h3>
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
                <option value="">General task</option>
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
              Task title
              <input
                name="title"
                minLength={2}
                maxLength={140}
                placeholder="Room turnover, linen check…"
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
              Due by
              <input name="dueAt" type="datetime-local" />
            </label>
            <label className="admin-operation-form__wide">
              Cleaning or inspection notes
              <textarea name="description" rows={3} maxLength={1500} />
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
              {pending ? "Saving…" : "Create task"}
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
        <div className="admin-loading">Loading housekeeping queue…</div>
      ) : data?.tasks.length ? (
        <div className="admin-operation-card-list">
          {data.tasks.map((task) => (
            <article className="admin-operation-card" key={task.id}>
              <div>
                <div className="admin-operation-card__heading">
                  <strong>{task.title}</strong>
                  <span
                    className={`admin-status admin-status--${task.status.toLowerCase()}`}
                  >
                    {statusLabel(task.status)}
                  </span>
                  <span
                    className={`admin-status admin-status--${task.priority.toLowerCase()}`}
                  >
                    {task.priority}
                  </span>
                </div>
                <div className="admin-operation-card__details">
                  <span>{task.branch.name}</span>
                  {task.room && (
                    <span>
                      {task.room.category.name} ·{" "}
                      {task.room.name || task.room.roomNumber}
                    </span>
                  )}
                  <span>
                    Assigned {task.assignedTo?.fullName ?? "Unassigned"}
                  </span>
                  <span>Due {dateTime(task.dueAt)}</span>
                  <span>Started {dateTime(task.startedAt)}</span>
                  {task.completedAt && (
                    <span>Completed {dateTime(task.completedAt)}</span>
                  )}
                </div>
                {task.description && (
                  <p className="admin-operation-card__notes">
                    {task.description}
                  </p>
                )}
              </div>
              <div className="admin-operation-card__actions">
                {canManage && (
                  <select
                    aria-label={`Assign ${task.title}`}
                    value={task.assignedToId ?? ""}
                    disabled={pending}
                    onChange={(event) =>
                      updateTask(task, {
                        assignedToId: event.target.value || null,
                      })
                    }
                  >
                    <option value="">Unassigned</option>
                    {data.staff
                      .filter(
                        (person) =>
                          person.branchIds.includes(task.branchId) ||
                          ["ADMIN", "SUPER_ADMIN"].includes(person.role),
                      )
                      .map((person) => (
                        <option key={person.id} value={person.id}>
                          {person.fullName}
                        </option>
                      ))}
                  </select>
                )}
                {task.status === "QUEUED" && (
                  <Button
                    size="sm"
                    disabled={pending}
                    onClick={() => updateTask(task, { status: "IN_PROGRESS" })}
                  >
                    Start
                  </Button>
                )}
                {task.status === "IN_PROGRESS" && (
                  <Button
                    size="sm"
                    disabled={pending}
                    onClick={() => updateTask(task, { status: "INSPECTED" })}
                  >
                    Ready for inspection
                  </Button>
                )}
                {task.status === "INSPECTED" && (
                  <Button
                    size="sm"
                    disabled={pending}
                    onClick={() => updateTask(task, { status: "COMPLETE" })}
                  >
                    Approve room
                  </Button>
                )}
                {["QUEUED", "IN_PROGRESS", "INSPECTED"].includes(
                  task.status,
                ) && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={pending}
                    onClick={() => updateTask(task, { status: "SKIPPED" })}
                  >
                    Skip
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="admin-empty-state">
          <span>
            <BedDouble aria-hidden="true" />
          </span>
          <strong>No housekeeping tasks</strong>
          <p>
            Room turns after guest checkout and new task assignments will appear
            here.
          </p>
        </div>
      )}
      <p className="admin-list-footnote">
        <Sparkles aria-hidden="true" /> Guest check-out automatically queues
        each room for cleaning. Rooms stay unavailable until an authorized staff
        member approves the inspection.
      </p>
    </section>
  );
}
