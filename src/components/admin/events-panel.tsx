"use client";

import { useState, type FormEvent } from "react";
import useSWR from "swr";
import {
  CalendarDays,
  CircleHelp,
  Plus,
  RefreshCw,
  Warehouse,
} from "lucide-react";
import { Button } from "@/components/ui/button";

type Branch = { id: string; name: string; currency: string };
type Venue = {
  id: string;
  branchId: string;
  branch: { name: string; currency: string };
  name: string;
  description: string | null;
  capacity: number;
  hourlyRate: string;
  halfDayRate: string;
  fullDayRate: string;
  isActive: boolean;
};
type EventReservation = {
  id: string;
  title: string;
  eventType: string;
  startsAt: string;
  endsAt: string;
  guestCount: number;
  status: string;
  quotedPrice: string;
  paymentStatus: string;
  due: string;
  notes: string | null;
  venue: { name: string };
  branch: { name: string; currency: string };
  guest: { fullName: string; email: string; phone: string | null };
};
type EventData = {
  branches: Branch[];
  venues: Venue[];
  reservations: EventReservation[];
};

const fetcher = async (url: string): Promise<EventData> => {
  const response = await fetch(url);
  const result = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(result.error ?? "Event records could not be loaded.");
  return result;
};

function money(value: string, currency: string) {
  return value
    ? new Intl.NumberFormat("en-LK", {
        style: "currency",
        currency,
        maximumFractionDigits: 2,
      }).format(Number(value))
    : "Quote pending";
}

function dateTime(value: string) {
  return new Intl.DateTimeFormat("en-LK", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Colombo",
  }).format(new Date(value));
}

function EventRow({
  item,
  canManage,
  onSave,
}: {
  item: EventReservation;
  canManage: boolean;
  onSave: (
    id: string,
    body: { status?: string; quotedPrice?: string },
  ) => Promise<void>;
}) {
  const [quote, setQuote] = useState(item.quotedPrice);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function save(body: { status?: string; quotedPrice?: string }) {
    setPending(true);
    setMessage("");
    try {
      await onSave(item.id, body);
      setMessage("Updated");
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not update the event.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <article className="admin-event-row">
      <div className="admin-event-row__main">
        <div className="admin-event-row__title">
          <strong>{item.title}</strong>
          <span
            className={`admin-status admin-status--${item.status.toLowerCase()}`}
          >
            {item.status.replaceAll("_", " ")}
          </span>
        </div>
        <p>
          {item.eventType.replaceAll("_", " ")} · {item.venue.name} ·{" "}
          {item.branch.name}
        </p>
        <small>
          {item.guest.fullName} · {item.guest.email}
          {item.guest.phone ? ` · ${item.guest.phone}` : ""}
        </small>
        <small>
          {dateTime(item.startsAt)} to {dateTime(item.endsAt)} ·{" "}
          {item.guestCount} guests
        </small>
        {item.notes && <p className="admin-event-row__notes">{item.notes}</p>}
      </div>
      <div className="admin-event-row__quote">
        <span>Quote · {money(item.quotedPrice, item.branch.currency)}</span>
        <span
          className={`admin-status admin-status--${item.paymentStatus.toLowerCase()}`}
        >
          {item.paymentStatus.replaceAll("_", " ")}
        </span>
      </div>
      {canManage && (
        <div className="admin-event-row__actions">
          {["INQUIRY", "QUOTED"].includes(item.status) && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void save({ status: "QUOTED", quotedPrice: quote });
              }}
            >
              <label className="sr-only" htmlFor={`quote-${item.id}`}>
                Event quote in {item.branch.currency}
              </label>
              <input
                id={`quote-${item.id}`}
                type="number"
                min="0.01"
                step="0.01"
                value={quote}
                onChange={(event) => setQuote(event.target.value)}
                placeholder="Quote amount"
                required
              />
              <Button type="submit" size="sm" disabled={pending}>
                {item.status === "QUOTED" ? "Update quote" : "Send quote"}
              </Button>
            </form>
          )}
          {item.status === "QUOTED" && (
            <Button
              size="sm"
              onClick={() => void save({ status: "CONFIRMED" })}
              disabled={pending}
            >
              Confirm
            </Button>
          )}
          {item.status === "CONFIRMED" && (
            <Button
              size="sm"
              onClick={() => void save({ status: "COMPLETED" })}
              disabled={pending}
            >
              Complete
            </Button>
          )}
          {["INQUIRY", "QUOTED", "CONFIRMED"].includes(item.status) && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => void save({ status: "CANCELLED" })}
              disabled={pending}
            >
              Cancel
            </Button>
          )}
          {message && (
            <small className="admin-event-row__message" role="status">
              {message}
            </small>
          )}
        </div>
      )}
    </article>
  );
}

export function EventsPanel({ canManage }: { canManage: boolean }) {
  const { data, error, isLoading, mutate } = useSWR<EventData>(
    "/api/admin/events",
    fetcher,
  );
  const [showForm, setShowForm] = useState(false);
  const [editingVenue, setEditingVenue] = useState<Venue | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function saveVenue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branchId: form.get("branchId"),
          name: form.get("name"),
          description: form.get("description"),
          capacity: Number(form.get("capacity")),
          hourlyRate: form.get("hourlyRate"),
          halfDayRate: form.get("halfDayRate"),
          fullDayRate: form.get("fullDayRate"),
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(result.error ?? "Venue could not be saved.");
      setMessage("Event venue added.");
      setShowForm(false);
      await mutate();
    } catch (caught) {
      setMessage(
        caught instanceof Error ? caught.message : "Venue could not be saved.",
      );
    } finally {
      setPending(false);
    }
  }

  async function updateVenue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingVenue) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(
        `/api/admin/events/venues/${editingVenue.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            branchId: form.get("branchId"),
            name: form.get("name"),
            description: form.get("description"),
            capacity: Number(form.get("capacity")),
            hourlyRate: form.get("hourlyRate"),
            halfDayRate: form.get("halfDayRate"),
            fullDayRate: form.get("fullDayRate"),
          }),
        },
      );
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(result.error ?? "Venue could not be updated.");
      setEditingVenue(null);
      setMessage("Venue details updated.");
      await mutate();
    } catch (caught) {
      setMessage(
        caught instanceof Error
          ? caught.message
          : "Venue could not be updated.",
      );
    } finally {
      setPending(false);
    }
  }

  async function updateEvent(
    id: string,
    body: { status?: string; quotedPrice?: string },
  ) {
    const response = await fetch(`/api/admin/events/reservations/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok)
      throw new Error(result.error ?? "Event could not be updated.");
    await mutate();
  }

  async function toggleVenue(venue: Venue) {
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/events/venues/${venue.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !venue.isActive }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(result.error ?? "Venue status could not be updated.");
      setMessage(
        venue.isActive
          ? "Venue archived. Existing event records remain intact."
          : "Venue is accepting new inquiries.",
      );
      await mutate();
    } catch (caught) {
      setMessage(
        caught instanceof Error
          ? caught.message
          : "Venue status could not be updated.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      className="admin-panel admin-list-panel events-panel"
      aria-labelledby="events-title"
    >
      <div className="admin-panel__heading admin-panel__heading--tools">
        <div>
          <p className="admin-eyebrow">GATHERINGS & OCCASIONS</p>
          <h2 id="events-title">Events</h2>
          <p>
            Manage venues, review inquiries, prepare quotes and track confirmed
            events.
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
            Add venue
          </Button>
        )}
      </div>
      {message && (
        <p className="admin-inline-notice" role="status">
          {message}
        </p>
      )}
      {showForm && canManage && (
        <form className="admin-venue-form" onSubmit={saveVenue}>
          <div className="admin-panel__heading">
            <div>
              <p className="admin-eyebrow">NEW EVENT SPACE</p>
              <h3>Add a venue</h3>
            </div>
          </div>
          <div className="admin-venue-form__grid">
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
              Venue name
              <input name="name" minLength={2} maxLength={120} required />
            </label>
            <label>
              Guest capacity
              <input
                name="capacity"
                type="number"
                min="1"
                max="1000"
                defaultValue="40"
                required
              />
            </label>
            <label>
              Hourly rate
              <input name="hourlyRate" type="number" min="0" step="0.01" />
            </label>
            <label>
              Half-day rate
              <input name="halfDayRate" type="number" min="0" step="0.01" />
            </label>
            <label>
              Full-day rate
              <input name="fullDayRate" type="number" min="0" step="0.01" />
            </label>
            <label className="admin-venue-form__wide">
              Description
              <input name="description" maxLength={1000} />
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
              {pending ? "Saving…" : "Create venue"}
            </Button>
          </div>
        </form>
      )}
      {editingVenue && canManage && (
        <form
          className="admin-venue-form"
          key={editingVenue.id}
          onSubmit={updateVenue}
        >
          <div className="admin-panel__heading">
            <div>
              <p className="admin-eyebrow">VENUE DETAILS</p>
              <h3>Edit {editingVenue.name}</h3>
            </div>
          </div>
          <div className="admin-venue-form__grid">
            <label>
              Branch
              <select
                name="branchId"
                defaultValue={editingVenue.branchId}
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
              Venue name
              <input
                name="name"
                minLength={2}
                maxLength={120}
                defaultValue={editingVenue.name}
                required
              />
            </label>
            <label>
              Guest capacity
              <input
                name="capacity"
                type="number"
                min="1"
                max="1000"
                defaultValue={editingVenue.capacity}
                required
              />
            </label>
            <label>
              Hourly rate
              <input
                name="hourlyRate"
                type="number"
                min="0"
                step="0.01"
                defaultValue={editingVenue.hourlyRate}
              />
            </label>
            <label>
              Half-day rate
              <input
                name="halfDayRate"
                type="number"
                min="0"
                step="0.01"
                defaultValue={editingVenue.halfDayRate}
              />
            </label>
            <label>
              Full-day rate
              <input
                name="fullDayRate"
                type="number"
                min="0"
                step="0.01"
                defaultValue={editingVenue.fullDayRate}
              />
            </label>
            <label className="admin-venue-form__wide">
              Description
              <input
                name="description"
                maxLength={1000}
                defaultValue={editingVenue.description ?? ""}
              />
            </label>
          </div>
          <div className="admin-form-actions">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditingVenue(null)}
            >
              Close
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save venue"}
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
        <div className="admin-loading">Loading event venues and inquiries…</div>
      ) : (
        <>
          <div className="admin-venue-grid">
            {data?.venues.length ? (
              data.venues.map((venue) => (
                <article className="admin-venue-card" key={venue.id}>
                  <div>
                    <span className="admin-package-card__icon">
                      <Warehouse aria-hidden="true" />
                    </span>
                    <span
                      className={`admin-status ${venue.isActive ? "admin-status--confirmed" : "admin-status--cancelled"}`}
                    >
                      {venue.isActive ? "ACTIVE" : "ARCHIVED"}
                    </span>
                  </div>
                  <p className="admin-eyebrow">
                    {venue.branch.name} · CAPACITY {venue.capacity}
                  </p>
                  <h3>{venue.name}</h3>
                  <p>{venue.description || "No venue description added."}</p>
                  <small>
                    Hourly {money(venue.hourlyRate, venue.branch.currency)} ·
                    Half day {money(venue.halfDayRate, venue.branch.currency)} ·
                    Full day {money(venue.fullDayRate, venue.branch.currency)}
                  </small>
                  {canManage && (
                    <div className="admin-venue-card__actions">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setEditingVenue(venue)}
                      >
                        Edit venue
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={pending}
                        onClick={() => toggleVenue(venue)}
                      >
                        {venue.isActive ? "Archive" : "Restore"}
                      </Button>
                    </div>
                  )}
                </article>
              ))
            ) : (
              <div className="admin-empty-state">
                <span>
                  <Warehouse aria-hidden="true" />
                </span>
                <strong>No venues recorded</strong>
                <p>Add a venue to receive event inquiries.</p>
              </div>
            )}
          </div>
          <div className="admin-event-inquiries">
            <div className="admin-panel__heading">
              <div>
                <p className="admin-eyebrow">CUSTOMER REQUESTS</p>
                <h3>Event inquiries</h3>
              </div>
            </div>
            {data?.reservations.length ? (
              data.reservations.map((item) => (
                <EventRow
                  key={item.id}
                  item={item}
                  canManage={canManage}
                  onSave={updateEvent}
                />
              ))
            ) : (
              <div className="admin-empty-state admin-empty-state--compact">
                <span>
                  <CalendarDays aria-hidden="true" />
                </span>
                <strong>No event inquiries yet</strong>
                <p>
                  Guest requests for gatherings and celebrations will appear
                  here.
                </p>
              </div>
            )}
          </div>
        </>
      )}
      <p className="admin-list-footnote">
        Event inquiries block overlapping venue requests while they are being
        reviewed. Final prices are staff quotes, not online charges.
      </p>
    </section>
  );
}
