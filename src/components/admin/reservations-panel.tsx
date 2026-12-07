"use client";

import { useState } from "react";
import useSWR from "swr";
import useSWRMutation from "swr/mutation";
import { CalendarDays, CircleHelp, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

const apiFetcher = async (url: string) => {
  const response = await fetch(url);
  const result = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(result.error ?? "The reservations could not be loaded.");
  return result;
};

type Reservation = {
  id: string;
  bookingReference: string;
  status: string;
  checkIn: string;
  checkOut: string;
  adults: number;
  children: number;
  totalAmount: string;
  currency: string;
  guestNotes: string | null;
  staffNotes: string | null;
  cancellation: { reason: string; requestedAt: string } | null;
  guest: { fullName: string; email: string; phone: string | null };
  branch: { name: string };
  rooms: Array<{
    room: {
      roomNumber: string;
      name: string | null;
      category: { name: string };
    };
  }>;
};

type StatusUpdate = { id: string; status: string; staffNotes?: string };

function ActionButtons({
  status,
  onUpdate,
  pending,
}: {
  status: string;
  onUpdate: (status: string) => void;
  pending: boolean;
}) {
  const actions: Record<
    string,
    Array<{ status: string; label: string; variant: "default" | "outline" }>
  > = {
    PENDING: [
      { status: "CONFIRMED", label: "Confirm", variant: "default" },
      { status: "CANCELLED", label: "Cancel", variant: "outline" },
    ],
    CONFIRMED: [
      { status: "CHECKED_IN", label: "Check in", variant: "default" },
      { status: "NO_SHOW", label: "No show", variant: "outline" },
      { status: "CANCELLED", label: "Cancel", variant: "outline" },
    ],
    CHECKED_IN: [
      { status: "CHECKED_OUT", label: "Check out", variant: "default" },
    ],
  };
  return (
    <div className="admin-row-actions">
      {(actions[status] ?? []).map((action) => (
        <Button
          key={action.status}
          type="button"
          size="sm"
          variant={action.variant}
          disabled={pending}
          onClick={() => onUpdate(action.status)}
        >
          {action.label}
        </Button>
      ))}
    </div>
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-LK", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Colombo",
  }).format(new Date(`${value}T00:00:00.000Z`));
}

export function ReservationsPanel({ canManage }: { canManage: boolean }) {
  const [status, setStatus] = useState("");
  const [pendingId, setPendingId] = useState("");
  const [message, setMessage] = useState("");
  const key = `/api/admin/reservations${status ? `?status=${encodeURIComponent(status)}` : ""}`;
  const { data, error, isLoading, mutate } = useSWR<{
    reservations: Reservation[];
  }>(key, apiFetcher);
  const { trigger } = useSWRMutation(
    "/api/admin/reservations",
    async (_url: string, { arg }: { arg: StatusUpdate }) => {
      const response = await fetch(`/api/admin/reservations/${arg.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: arg.status,
          staffNotes: arg.staffNotes,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(
          result.error ?? "The reservation could not be updated.",
        );
      return result;
    },
  );

  async function updateStatus(reservation: Reservation, nextStatus: string) {
    setPendingId(reservation.id);
    setMessage("");
    try {
      await trigger({ id: reservation.id, status: nextStatus });
      setMessage(
        `${reservation.bookingReference} updated to ${nextStatus.replaceAll("_", " ").toLowerCase()}.`,
      );
      await mutate();
    } catch (caught) {
      setMessage(
        caught instanceof Error
          ? caught.message
          : "The reservation could not be updated.",
      );
    } finally {
      setPendingId("");
    }
  }

  return (
    <section
      className="admin-panel admin-list-panel"
      aria-labelledby="reservations-title"
    >
      <div className="admin-panel__heading admin-panel__heading--tools">
        <div>
          <p className="admin-eyebrow">GUEST STAYS</p>
          <h2 id="reservations-title">Reservations</h2>
          <p>Review requests and record each stay transition.</p>
        </div>
        <label className="admin-filter">
          Filter by status
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="">All statuses</option>
            <option value="PENDING">Pending</option>
            <option value="CONFIRMED">Confirmed</option>
            <option value="CHECKED_IN">Checked in</option>
            <option value="CHECKED_OUT">Checked out</option>
            <option value="CANCELLED">Cancelled</option>
            <option value="NO_SHOW">No show</option>
          </select>
        </label>
      </div>
      {message && (
        <p className="admin-inline-notice" role="status">
          {message}
        </p>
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
        <div className="admin-loading">Loading reservations…</div>
      ) : data?.reservations.length ? (
        <div className="admin-table-wrap">
          <table className="admin-table admin-reservation-table">
            <thead>
              <tr>
                <th>GUEST / REFERENCE</th>
                <th>STAY</th>
                <th>ROOMS</th>
                <th>BRANCH</th>
                <th>STATUS</th>
                <th>TOTAL</th>
                {canManage && <th>ACTIONS</th>}
              </tr>
            </thead>
            <tbody>
              {data.reservations.map((reservation) => (
                <tr key={reservation.id}>
                  <td>
                    <strong>{reservation.guest.fullName}</strong>
                    <small>
                      {reservation.bookingReference} · {reservation.guest.email}
                    </small>
                    {reservation.cancellation && (
                      <small className="admin-cancellation-request">
                        Guest cancellation request:{" "}
                        {reservation.cancellation.reason}
                      </small>
                    )}
                  </td>
                  <td>
                    {formatDate(reservation.checkIn)}
                    <small>to {formatDate(reservation.checkOut)}</small>
                  </td>
                  <td>
                    {reservation.rooms
                      .map(
                        ({ room }) =>
                          `${room.category.name} · ${room.roomNumber}`,
                      )
                      .join(", ") || "—"}
                  </td>
                  <td>{reservation.branch.name}</td>
                  <td>
                    <span
                      className={`admin-status admin-status--${reservation.status.toLowerCase()}`}
                    >
                      {reservation.status.replaceAll("_", " ")}
                    </span>
                  </td>
                  <td>
                    {new Intl.NumberFormat("en-LK", {
                      style: "currency",
                      currency: reservation.currency,
                      maximumFractionDigits: 0,
                    }).format(Number(reservation.totalAmount))}
                  </td>
                  {canManage && (
                    <td>
                      <ActionButtons
                        status={reservation.status}
                        pending={pendingId === reservation.id}
                        onUpdate={(nextStatus) =>
                          updateStatus(reservation, nextStatus)
                        }
                      />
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
            <CalendarDays aria-hidden="true" />
          </span>
          <strong>No reservations found</strong>
          <p>
            Guest stays and booking requests will appear here when they are
            recorded.
          </p>
        </div>
      )}
      <p className="admin-list-footnote">
        Showing up to 100 most recent records. Guest contact details are visible
        only to authorized staff.
      </p>
    </section>
  );
}
