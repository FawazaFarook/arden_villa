"use client";

import { useState, type FormEvent } from "react";
import useSWR from "swr";
import useSWRMutation from "swr/mutation";
import {
  BedDouble,
  Building2,
  CircleHelp,
  Plus,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

const apiFetcher = async (url: string) => {
  const response = await fetch(url);
  const result = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(result.error ?? "Rooms could not be loaded.");
  return result;
};

type Branch = { id: string; name: string };
type Room = {
  id: string;
  branchId: string;
  roomNumber: string;
  name: string | null;
  floor: number | null;
  status: string;
  maxOccupancy: number | null;
  category: {
    name: string;
    baseRate: string;
    maxOccupancy: number;
    bedConfiguration: string | null;
  };
  branch: { name: string; currency: string };
};

export function RoomsPanel({
  branches,
  canManage,
}: {
  branches: Branch[];
  canManage: boolean;
}) {
  const [showForm, setShowForm] = useState(false);
  const [pendingRoom, setPendingRoom] = useState("");
  const [message, setMessage] = useState("");
  const { data, error, isLoading, mutate } = useSWR<{ rooms: Room[] }>(
    "/api/admin/rooms",
    apiFetcher,
  );
  const { trigger: createRoom, isMutating: isCreating } = useSWRMutation(
    "/api/admin/rooms",
    async (
      url: string,
      { arg }: { arg: Record<string, FormDataEntryValue> },
    ) => {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(arg),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(result.error ?? "The room could not be created.");
      return result;
    },
  );
  const { trigger: updateRoom } = useSWRMutation(
    "/api/admin/rooms/status",
    async (_url: string, { arg }: { arg: { id: string; status: string } }) => {
      const response = await fetch(`/api/admin/rooms/${arg.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: arg.status }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(
          result.error ?? "The room status could not be updated.",
        );
      return result;
    },
  );

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setMessage("");
    try {
      await createRoom(Object.fromEntries(form.entries()));
      setMessage("Room added to inventory.");
      formElement.reset();
      setShowForm(false);
      await mutate();
    } catch (caught) {
      setMessage(
        caught instanceof Error
          ? caught.message
          : "The room could not be created.",
      );
    }
  }

  async function handleStatus(room: Room, nextStatus: string) {
    setPendingRoom(room.id);
    setMessage("");
    try {
      await updateRoom({ id: room.id, status: nextStatus });
      setMessage(`${room.category.name} ${room.roomNumber} updated.`);
      await mutate();
    } catch (caught) {
      setMessage(
        caught instanceof Error
          ? caught.message
          : "The room status could not be updated.",
      );
    } finally {
      setPendingRoom("");
    }
  }

  return (
    <section
      className="admin-panel admin-list-panel"
      aria-labelledby="rooms-title"
    >
      <div className="admin-panel__heading admin-panel__heading--tools">
        <div>
          <p className="admin-eyebrow">ACCOMMODATION</p>
          <h2 id="rooms-title">Rooms & categories</h2>
          <p>Manage room inventory, guest capacity, and base rates.</p>
        </div>
        {canManage && (
          <Button
            onClick={() => {
              setShowForm(!showForm);
              setMessage("");
            }}
          >
            <Plus data-icon="inline-start" />
            Add room
          </Button>
        )}
      </div>
      {message && (
        <p className="admin-inline-notice" role="status">
          {message}
        </p>
      )}
      {showForm && (
        <form className="admin-room-form" onSubmit={handleCreate}>
          <div className="admin-panel__heading">
            <div>
              <p className="admin-eyebrow">NEW INVENTORY</p>
              <h3>Add a room</h3>
            </div>
          </div>
          {branches.length ? (
            <FieldGroup className="admin-room-form__grid">
              <Field>
                <FieldLabel htmlFor="room-branch">Branch</FieldLabel>
                <select
                  id="room-branch"
                  name="branchId"
                  required
                  defaultValue=""
                >
                  <option value="" disabled>
                    Select branch
                  </option>
                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="room-number">Room number</FieldLabel>
                <Input
                  id="room-number"
                  name="roomNumber"
                  maxLength={30}
                  required
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="room-name">
                  Display name (optional)
                </FieldLabel>
                <Input id="room-name" name="name" maxLength={120} />
              </Field>
              <Field>
                <FieldLabel htmlFor="room-category">Category</FieldLabel>
                <Input
                  id="room-category"
                  name="categoryName"
                  maxLength={80}
                  placeholder="e.g. Garden room"
                  required
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="room-rate">
                  Base rate per night (LKR)
                </FieldLabel>
                <Input
                  id="room-rate"
                  name="baseRate"
                  type="number"
                  min="0"
                  max="10000000"
                  step="0.01"
                  required
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="room-capacity">Maximum guests</FieldLabel>
                <Input
                  id="room-capacity"
                  name="maxOccupancy"
                  type="number"
                  min="1"
                  max="20"
                  step="1"
                  required
                />
              </Field>
            </FieldGroup>
          ) : (
            <p className="admin-inline-notice">
              <Building2 aria-hidden="true" /> Create a branch before adding
              rooms.
            </p>
          )}
          <div className="admin-form-actions">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowForm(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isCreating || !branches.length}>
              {isCreating ? "Saving…" : "Add room"}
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
        <div className="admin-loading">Loading room inventory…</div>
      ) : data?.rooms.length ? (
        <div className="admin-table-wrap">
          <table className="admin-table admin-room-table">
            <thead>
              <tr>
                <th>ROOM</th>
                <th>BRANCH</th>
                <th>CATEGORY</th>
                <th>CAPACITY</th>
                <th>BASE RATE</th>
                <th>STATUS</th>
                {canManage && <th>UPDATE</th>}
              </tr>
            </thead>
            <tbody>
              {data.rooms.map((room) => (
                <tr key={room.id}>
                  <td>
                    <strong>{room.name || room.roomNumber}</strong>
                    <small>
                      {room.name
                        ? `Room ${room.roomNumber}`
                        : "Inventory identifier"}
                    </small>
                  </td>
                  <td>{room.branch.name}</td>
                  <td>
                    {room.category.name}
                    <small>
                      {room.category.bedConfiguration ||
                        "Bed setup not specified"}
                    </small>
                  </td>
                  <td>
                    {room.maxOccupancy ?? room.category.maxOccupancy} guests
                  </td>
                  <td>
                    {new Intl.NumberFormat("en-LK", {
                      style: "currency",
                      currency: room.branch.currency,
                      maximumFractionDigits: 0,
                    }).format(Number(room.category.baseRate))}
                    <small>per night</small>
                  </td>
                  <td>
                    <span
                      className={`admin-status admin-status--${room.status.toLowerCase()}`}
                    >
                      {room.status.replaceAll("_", " ")}
                    </span>
                  </td>
                  {canManage && (
                    <td>
                      <select
                        aria-label={`Set status for ${room.roomNumber}`}
                        value={
                          room.status === "OCCUPIED" ||
                          room.status === "RESERVED"
                            ? room.status
                            : room.status
                        }
                        disabled={
                          pendingRoom === room.id ||
                          room.status === "OCCUPIED" ||
                          room.status === "RESERVED"
                        }
                        onChange={(event) =>
                          handleStatus(room, event.target.value)
                        }
                      >
                        <option value="AVAILABLE">Available</option>
                        <option value="CLEANING">Cleaning</option>
                        <option value="MAINTENANCE">Maintenance</option>
                        <option value="INACTIVE">Inactive</option>
                        {room.status === "OCCUPIED" && (
                          <option value="OCCUPIED">Occupied</option>
                        )}
                        {room.status === "RESERVED" && (
                          <option value="RESERVED">Reserved</option>
                        )}
                      </select>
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
            <BedDouble aria-hidden="true" />
          </span>
          <strong>No rooms recorded</strong>
          <p>Add a branch and room inventory to start managing availability.</p>
        </div>
      )}
      <p className="admin-list-footnote">
        Room pricing is stored per category. Seasonal rates are applied by the
        availability and reservation services.
      </p>
    </section>
  );
}
