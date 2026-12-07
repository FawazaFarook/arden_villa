"use client";

import { useState, type FormEvent } from "react";
import useSWR from "swr";
import {
  Check,
  CircleHelp,
  Pencil,
  Plus,
  RefreshCw,
  Waves,
} from "lucide-react";
import { Button } from "@/components/ui/button";

type Branch = { id: string; name: string; currency: string };
type PackageReservation = {
  id: string;
  bookingReference: string;
  visitDate: string;
  startTime: string;
  durationHours: number;
  adults: number;
  children: number;
  guestCount: number;
  status: string;
  totalAmount: string;
  paymentStatus: string;
  due: string;
  notes: string | null;
  guest: { fullName: string; email: string };
};
type PackageRecord = {
  id: string;
  branchId: string;
  branch: { name: string; currency: string };
  name: string;
  description: string | null;
  packageType: string;
  adultPrice: string;
  childPrice: string;
  capacity: number;
  operatingHours: string;
  imageUrl: string | null;
  isActive: boolean;
  startsAt: string;
  endsAt: string;
  inclusions: string[];
  reservations: PackageReservation[];
};
type PackageData = { packages: PackageRecord[]; branches: Branch[] };

const fetcher = async (url: string): Promise<PackageData> => {
  const response = await fetch(url);
  const result = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(result.error ?? "Package records could not be loaded.");
  return result;
};

function money(amount: string, currency: string) {
  return new Intl.NumberFormat("en-LK", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(Number(amount));
}

function dateLabel(value: string) {
  return new Intl.DateTimeFormat("en-LK", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Colombo",
  }).format(new Date(`${value}T00:00:00.000Z`));
}

export function PackagesPanel({ canManage }: { canManage: boolean }) {
  const { data, error, isLoading, mutate } = useSWR<PackageData>(
    "/api/admin/packages",
    fetcher,
  );
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<PackageRecord | null>(null);
  const [pending, setPending] = useState(false);
  const [pendingId, setPendingId] = useState("");
  const [message, setMessage] = useState("");

  async function savePackage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const payload = {
      branchId: String(form.get("branchId") ?? ""),
      name: String(form.get("name") ?? ""),
      description: String(form.get("description") ?? ""),
      packageType: String(form.get("packageType") ?? ""),
      adultPrice: String(form.get("adultPrice") ?? ""),
      childPrice: String(form.get("childPrice") ?? ""),
      capacity: Number(form.get("capacity")),
      operatingHours: String(form.get("operatingHours") ?? ""),
      imageUrl: String(form.get("imageUrl") ?? ""),
      startsAt: String(form.get("startsAt") ?? ""),
      endsAt: String(form.get("endsAt") ?? ""),
      inclusions: String(form.get("inclusions") ?? "")
        .split("\n")
        .map((item) => item.trim())
        .filter(Boolean),
    };
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(
        editing ? `/api/admin/packages/${editing.id}` : "/api/admin/packages",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(result.error ?? "Package could not be saved.");
      setMessage(
        editing ? "Package details updated." : "Package added to the catalog.",
      );
      setEditing(null);
      setShowForm(false);
      await mutate();
    } catch (caught) {
      setMessage(
        caught instanceof Error
          ? caught.message
          : "Package could not be saved.",
      );
    } finally {
      setPending(false);
    }
  }

  async function togglePackage(item: PackageRecord) {
    setPendingId(item.id);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/packages/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !item.isActive }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(result.error ?? "Package status could not be updated.");
      setMessage(
        item.isActive
          ? "Package archived. Booking history remains intact."
          : "Package is available for new bookings.",
      );
      await mutate();
    } catch (caught) {
      setMessage(
        caught instanceof Error
          ? caught.message
          : "Package status could not be updated.",
      );
    } finally {
      setPendingId("");
    }
  }

  async function updateReservation(reservationId: string, status: string) {
    setPendingId(reservationId);
    setMessage("");
    try {
      const response = await fetch(
        `/api/admin/package-reservations/${reservationId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status }),
        },
      );
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(result.error ?? "Booking status could not be updated.");
      setMessage(`Day-out booking updated to ${status.toLowerCase()}.`);
      await mutate();
    } catch (caught) {
      setMessage(
        caught instanceof Error
          ? caught.message
          : "Booking status could not be updated.",
      );
    } finally {
      setPendingId("");
    }
  }

  function beginEdit(item: PackageRecord) {
    setEditing(item);
    setShowForm(true);
    setMessage("");
  }

  const packageList = data?.packages ?? [];
  const reservations = packageList.flatMap((item) =>
    item.reservations.map((reservation) => ({
      ...reservation,
      packageName: item.name,
      branchName: item.branch.name,
      currency: item.branch.currency,
    })),
  );

  return (
    <section
      className="admin-panel admin-list-panel packages-panel"
      aria-labelledby="packages-title"
    >
      <div className="admin-panel__heading admin-panel__heading--tools">
        <div>
          <p className="admin-eyebrow">POOL & DAY-OUT</p>
          <h2 id="packages-title">Packages</h2>
          <p>
            Manage guest pricing, operating windows, daily capacity and
            reservations.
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
            Add package
          </Button>
        )}
      </div>
      {message && (
        <p className="admin-inline-notice" role="status">
          {message}
        </p>
      )}
      {showForm && canManage && (
        <form
          className="admin-package-form"
          key={editing?.id ?? "new-package"}
          onSubmit={savePackage}
        >
          <div className="admin-panel__heading">
            <div>
              <p className="admin-eyebrow">
                {editing ? "EDIT CATALOG" : "NEW CATALOG ITEM"}
              </p>
              <h3>{editing ? "Update package" : "Add a package"}</h3>
            </div>
          </div>
          <div className="admin-package-form__grid">
            <label>
              Branch
              <select
                name="branchId"
                defaultValue={editing?.branchId ?? data?.branches[0]?.id ?? ""}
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
              Package name
              <input
                name="name"
                minLength={2}
                maxLength={120}
                defaultValue={editing?.name ?? ""}
                required
              />
            </label>
            <label>
              Type
              <select
                name="packageType"
                defaultValue={editing?.packageType ?? "POOL"}
              >
                <option value="POOL">Swimming pool</option>
                <option value="DAY_OUT">Day-out</option>
                <option value="SPECIAL_EVENT">Special event</option>
              </select>
            </label>
            <label>
              Adult price (LKR)
              <input
                name="adultPrice"
                type="number"
                min="0.01"
                step="0.01"
                defaultValue={editing?.adultPrice ?? ""}
                required
              />
            </label>
            <label>
              Child price (LKR)
              <input
                name="childPrice"
                type="number"
                min="0"
                step="0.01"
                defaultValue={editing?.childPrice ?? "0"}
                required
              />
            </label>
            <label>
              Capacity per overlapping time
              <input
                name="capacity"
                type="number"
                min="1"
                max="500"
                defaultValue={editing?.capacity ?? 30}
                required
              />
            </label>
            <label>
              Operating hours
              <input
                name="operatingHours"
                type="text"
                placeholder="10:00-18:00"
                pattern="([01][0-9]|2[0-3]):[0-5][0-9]-([01][0-9]|2[0-3]):[0-5][0-9]"
                defaultValue={editing?.operatingHours ?? "10:00-18:00"}
                required
              />
              <small>24-hour local time, for example 10:00-18:00.</small>
            </label>
            <label>
              Available from
              <input
                name="startsAt"
                type="date"
                defaultValue={editing?.startsAt ?? ""}
              />
            </label>
            <label>
              Available through
              <input
                name="endsAt"
                type="date"
                defaultValue={editing?.endsAt ?? ""}
              />
            </label>
            <label className="admin-package-form__wide">
              Image URL (optional)
              <input
                name="imageUrl"
                type="url"
                maxLength={2048}
                defaultValue={editing?.imageUrl ?? ""}
              />
            </label>
            <label className="admin-package-form__wide">
              Description
              <textarea
                name="description"
                maxLength={1000}
                rows={2}
                defaultValue={editing?.description ?? ""}
              />
            </label>
            <label className="admin-package-form__wide">
              Inclusions <small>One item per line.</small>
              <textarea
                name="inclusions"
                rows={3}
                maxLength={4000}
                defaultValue={editing?.inclusions.join("\n") ?? ""}
              />
            </label>
          </div>
          <div className="admin-form-actions">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setShowForm(false);
                setEditing(null);
              }}
            >
              Close
            </Button>
            <Button type="submit" disabled={pending || !data?.branches.length}>
              {pending
                ? "Saving…"
                : editing
                  ? "Save package"
                  : "Create package"}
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
        <div className="admin-loading">Loading packages…</div>
      ) : packageList.length ? (
        <div className="admin-package-grid">
          {packageList.map((item) => (
            <article className="admin-package-card" key={item.id}>
              <div className="admin-package-card__top">
                <span className="admin-package-card__icon">
                  <Waves aria-hidden="true" />
                </span>
                <span
                  className={`admin-status ${item.isActive ? "admin-status--confirmed" : "admin-status--cancelled"}`}
                >
                  {item.isActive ? "ACTIVE" : "ARCHIVED"}
                </span>
              </div>
              <p className="admin-eyebrow">
                {item.branch.name} · {item.packageType.replaceAll("_", " ")}
              </p>
              <h3>{item.name}</h3>
              <p className="admin-package-card__description">
                {item.description || "No description added."}
              </p>
              <div className="admin-package-card__facts">
                <span>
                  Adult{" "}
                  <strong>
                    {money(item.adultPrice, item.branch.currency)}
                  </strong>
                </span>
                <span>
                  Child{" "}
                  <strong>
                    {money(item.childPrice, item.branch.currency)}
                  </strong>
                </span>
                <span>
                  Capacity <strong>{item.capacity}</strong>
                </span>
                <span>
                  Hours <strong>{item.operatingHours.replace("-", "–")}</strong>
                </span>
              </div>
              {item.inclusions.length > 0 && (
                <ul className="admin-package-inclusions">
                  {item.inclusions.slice(0, 3).map((inclusion) => (
                    <li key={inclusion}>{inclusion}</li>
                  ))}
                </ul>
              )}
              {canManage && (
                <div className="admin-package-card__actions">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => beginEdit(item)}
                  >
                    <Pencil data-icon="inline-start" />
                    Edit
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={pendingId === item.id}
                    onClick={() => togglePackage(item)}
                  >
                    {item.isActive ? "Archive" : "Restore"}
                  </Button>
                </div>
              )}
            </article>
          ))}
        </div>
      ) : (
        <div className="admin-empty-state">
          <span>
            <Waves aria-hidden="true" />
          </span>
          <strong>No packages added</strong>
          <p>
            Create pool and day-out packages to make them available to guests.
          </p>
        </div>
      )}

      <div className="admin-package-reservations">
        <div className="admin-panel__heading">
          <div>
            <p className="admin-eyebrow">GUEST BOOKINGS</p>
            <h3>Package reservations</h3>
          </div>
        </div>
        {reservations.length ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>GUEST / BOOKING</th>
                  <th>EXPERIENCE</th>
                  <th>VISIT</th>
                  <th>GUESTS</th>
                  <th>PAYMENT</th>
                  <th>STATUS</th>
                  {canManage && <th>ACTIONS</th>}
                </tr>
              </thead>
              <tbody>
                {reservations.map((reservation) => (
                  <tr key={reservation.id}>
                    <td>
                      <strong>{reservation.guest.fullName}</strong>
                      <small>
                        {reservation.bookingReference} ·{" "}
                        {reservation.guest.email}
                      </small>
                    </td>
                    <td>
                      {reservation.packageName}
                      <small>{reservation.branchName}</small>
                    </td>
                    <td>
                      {dateLabel(reservation.visitDate)}
                      <small>
                        {reservation.startTime} · {reservation.durationHours}h
                      </small>
                    </td>
                    <td>
                      {reservation.adults} adult
                      {reservation.adults === 1 ? "" : "s"}
                      {reservation.children
                        ? `, ${reservation.children} child${reservation.children === 1 ? "" : "ren"}`
                        : ""}
                    </td>
                    <td>
                      <span
                        className={`admin-status admin-status--${reservation.paymentStatus.toLowerCase()}`}
                      >
                        {reservation.paymentStatus.replaceAll("_", " ")}
                      </span>
                      <small>
                        {money(reservation.due, reservation.currency)} due
                      </small>
                    </td>
                    <td>
                      <span
                        className={`admin-status admin-status--${reservation.status.toLowerCase()}`}
                      >
                        {reservation.status.replaceAll("_", " ")}
                      </span>
                    </td>
                    {canManage && (
                      <td>
                        <div className="admin-row-actions">
                          {reservation.status === "PENDING" && (
                            <Button
                              size="sm"
                              disabled={pendingId === reservation.id}
                              onClick={() =>
                                updateReservation(reservation.id, "CONFIRMED")
                              }
                            >
                              <Check data-icon="inline-start" />
                              Confirm
                            </Button>
                          )}
                          {["PENDING", "CONFIRMED"].includes(
                            reservation.status,
                          ) && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={pendingId === reservation.id}
                              onClick={() =>
                                updateReservation(reservation.id, "CANCELLED")
                              }
                            >
                              Cancel
                            </Button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="admin-empty-state admin-empty-state--compact">
            <span>
              <Waves aria-hidden="true" />
            </span>
            <strong>No package bookings yet</strong>
            <p>Guest requests will appear here.</p>
          </div>
        )}
      </div>
    </section>
  );
}
