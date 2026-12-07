"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  ArrowRight,
  CalendarDays,
  Clock3,
  MapPin,
  Users,
  Waves,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { AvailabilityResults } from "@/components/public/availability-results";

type VisitMode = "stay" | "pool";
type Branch = { id: string; name: string; slug: string; currency: string };
type BranchResponse = { branches: Branch[] };
type AvailabilityResponse = {
  rooms: Array<{
    id: string;
    name: string | null;
    maxOccupancy: number | null;
    category: {
      name: string;
      description: string | null;
      maxOccupancy: number;
      bedConfiguration: string | null;
    };
    totalAmount: string;
    currency: string;
  }>;
};
type Search = {
  branchId: string;
  checkIn: string;
  checkOut: string;
  guests: number;
};
type PackageItem = {
  id: string;
  branchId: string;
  name: string;
  packageType: string;
  adultPrice: string;
  childPrice: string;
  capacity: number;
  operatingHours: string;
  branch: { currency: string };
  inclusions: Array<{ id: string; description: string }>;
};
type PackageResponse = { packages: PackageItem[] };
type BookingResult = {
  bookingReference: string;
  packageName: string;
  visitDate: string;
  startTime: string;
  durationHours: number;
  guestCount: number;
  status: string;
  totalAmount: string;
  currency: string;
  paymentStatus: string;
};

async function jsonFetcher<T>(url: string): Promise<T> {
  const response = await fetch(url);
  const result = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(result.error ?? "Could not load local booking data.");
  return result as T;
}

function currency(value: string, code: string) {
  return new Intl.NumberFormat("en-LK", {
    style: "currency",
    currency: code,
    maximumFractionDigits: 2,
  }).format(Number(value));
}

export function BookingWidget() {
  const [mode, setMode] = useState<VisitMode>("pool");
  const [branchId, setBranchId] = useState("");
  const [packageId, setPackageId] = useState("");
  const [search, setSearch] = useState<Search | null>(null);
  const [message, setMessage] = useState("");
  const [needsAccount, setNeedsAccount] = useState(false);
  const [bookingResult, setBookingResult] = useState<BookingResult | null>(
    null,
  );
  const [pending, setPending] = useState(false);
  const [adults, setAdults] = useState(1);
  const [children, setChildren] = useState(0);
  const [durationHours, setDurationHours] = useState(1);
  const idempotencyKey = useRef<string | null>(null);
  const {
    data: branchData,
    error: branchError,
    isLoading: branchesLoading,
  } = useSWR<BranchResponse>("/api/branches", jsonFetcher, {
    revalidateOnFocus: false,
  });
  const availabilityKey = search
    ? `/api/availability?branchId=${encodeURIComponent(search.branchId)}&checkIn=${encodeURIComponent(search.checkIn)}&checkOut=${encodeURIComponent(search.checkOut)}`
    : null;
  const {
    data: availability,
    error: availabilityError,
    isLoading: availabilityLoading,
  } = useSWR<AvailabilityResponse>(availabilityKey, jsonFetcher, {
    revalidateOnFocus: false,
  });
  const packageKey =
    branchId && mode === "pool"
      ? `/api/packages?branchId=${encodeURIComponent(branchId)}`
      : null;
  const {
    data: packageData,
    error: packageError,
    isLoading: packagesLoading,
  } = useSWR<PackageResponse>(packageKey, jsonFetcher, {
    revalidateOnFocus: false,
  });
  const packages =
    packageData?.packages.filter((item) =>
      ["POOL", "DAY_OUT"].includes(item.packageType),
    ) ?? [];
  const selectedPackage = packages.find((item) => item.id === packageId);
  const multiplier =
    selectedPackage?.packageType === "POOL" ? durationHours : 1;
  const estimate = selectedPackage
    ? (Number(selectedPackage.adultPrice) * adults +
        Number(selectedPackage.childPrice) * children) *
      multiplier
    : null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setSearch(null);
    setNeedsAccount(false);
    const form = event.currentTarget;
    const data = new FormData(form);
    const selectedBranchId = String(data.get("branchId") ?? "");
    if (!selectedBranchId) {
      setMessage(
        branchError?.message ??
          "Set up an active local branch before checking availability.",
      );
      return;
    }
    if (mode === "stay") {
      const checkIn = String(data.get("arrival") ?? "");
      const checkOut = String(data.get("departure") ?? "");
      if (checkOut <= checkIn) {
        setMessage("Please choose a check-out date after your check-in date.");
        return;
      }
      setSearch({
        branchId: selectedBranchId,
        checkIn,
        checkOut,
        guests: Number(data.get("guests")),
      });
      return;
    }

    const visitDate = String(data.get("visitDate") ?? "");
    const startTime = String(data.get("startTime") ?? "");
    if (!selectedPackage) {
      setMessage("Choose an active pool or day-out package first.");
      return;
    }
    setPending(true);
    try {
      idempotencyKey.current ??= crypto.randomUUID();
      const response = await fetch("/api/package-reservations", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey.current,
        },
        body: JSON.stringify({
          packageId,
          visitDate,
          startTime,
          durationHours:
            selectedPackage.packageType === "POOL" ? durationHours : 1,
          adults,
          children,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setNeedsAccount(response.status === 401);
        throw new Error(
          payload.error ?? "Your day-out booking could not be saved.",
        );
      }
      idempotencyKey.current = null;
      setBookingResult(payload.reservation as BookingResult);
      setPackageId("");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Your day-out booking could not be saved.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="booking-card">
      <div
        className="booking-tabs"
        role="group"
        aria-label="Choose an experience"
      >
        <button
          className={mode === "pool" ? "booking-tab active" : "booking-tab"}
          type="button"
          aria-pressed={mode === "pool"}
          onClick={() => {
            setMode("pool");
            setMessage("");
            setSearch(null);
            setBookingResult(null);
          }}
        >
          Pool & day-out
        </button>
        <button
          className={mode === "stay" ? "booking-tab active" : "booking-tab"}
          type="button"
          aria-pressed={mode === "stay"}
          onClick={() => {
            setMode("stay");
            setMessage("");
            setSearch(null);
            setBookingResult(null);
          }}
        >
          Private stay
        </button>
      </div>
      <form
        className="booking-form"
        onChange={() => {
          idempotencyKey.current = null;
        }}
        onSubmit={handleSubmit}
      >
        <label className="booking-field">
          <span className="booking-label">
            <MapPin aria-hidden="true" /> LOCATION
          </span>
          <select
            name="branchId"
            value={branchId}
            onChange={(event) => {
              setBranchId(event.target.value);
              setPackageId("");
              setSearch(null);
              setMessage("");
              setBookingResult(null);
            }}
            required
            aria-label="Choose a branch"
          >
            <option value="" disabled>
              {branchesLoading ? "Loading branches…" : "Choose a location"}
            </option>
            {branchData?.branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
            {!branchesLoading && !branchData?.branches.length && (
              <option value="" disabled>
                {branchError
                  ? "Local database unavailable"
                  : "No active branches yet"}
              </option>
            )}
          </select>
        </label>
        {mode === "pool" ? (
          <>
            <label className="booking-field">
              <span className="booking-label">
                <Waves aria-hidden="true" /> PACKAGE
              </span>
              <select
                name="packageId"
                value={packageId}
                onChange={(event) => {
                  setPackageId(event.target.value);
                  setBookingResult(null);
                  setMessage("");
                }}
                aria-label="Choose a pool or day-out package"
                required
                disabled={!branchId || packagesLoading}
              >
                <option value="" disabled>
                  {packagesLoading ? "Loading packages…" : "Choose a package"}
                </option>
                {packages.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} ·{" "}
                    {currency(item.adultPrice, item.branch.currency)} / adult
                    {item.packageType === "POOL" ? " / hour" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="booking-field">
              <span className="booking-label">
                <CalendarDays aria-hidden="true" /> VISIT DATE
              </span>
              <input
                name="visitDate"
                type="date"
                required
                aria-label="Visit date"
              />
            </label>
            <label className="booking-field">
              <span className="booking-label">
                <Clock3 aria-hidden="true" /> START TIME
              </span>
              <input
                name="startTime"
                type="time"
                defaultValue="10:00"
                required
                aria-label="Package start time"
              />
            </label>
            <label className="booking-field">
              <span className="booking-label">
                <Users aria-hidden="true" /> ADULTS
              </span>
              <select
                name="adults"
                value={adults}
                onChange={(event) => setAdults(Number(event.target.value))}
                aria-label="Number of adults"
              >
                {Array.from({ length: 12 }, (_, index) => index + 1).map(
                  (count) => (
                    <option key={count} value={count}>
                      {count} adult{count === 1 ? "" : "s"}
                    </option>
                  ),
                )}
              </select>
            </label>
            <label className="booking-field">
              <span className="booking-label">
                <Users aria-hidden="true" /> CHILDREN
              </span>
              <select
                name="children"
                value={children}
                onChange={(event) => setChildren(Number(event.target.value))}
                aria-label="Number of children"
              >
                {Array.from({ length: 9 }, (_, index) => index).map((count) => (
                  <option key={count} value={count}>
                    {count} child{count === 1 ? "" : "ren"}
                  </option>
                ))}
              </select>
            </label>
            {selectedPackage?.packageType === "POOL" && (
              <label className="booking-field">
                <span className="booking-label">
                  <Clock3 aria-hidden="true" /> HOURS
                </span>
                <select
                  name="durationHours"
                  value={durationHours}
                  onChange={(event) =>
                    setDurationHours(Number(event.target.value))
                  }
                  aria-label="Pool visit duration"
                >
                  {Array.from({ length: 8 }, (_, index) => index + 1).map(
                    (count) => (
                      <option key={count} value={count}>
                        {count} hour{count === 1 ? "" : "s"}
                      </option>
                    ),
                  )}
                </select>
              </label>
            )}
          </>
        ) : (
          <>
            <label className="booking-field">
              <span className="booking-label">
                <CalendarDays aria-hidden="true" /> CHECK IN
              </span>
              <input
                name="arrival"
                type="date"
                required
                aria-label="Check-in date"
              />
            </label>
            <label className="booking-field">
              <span className="booking-label">
                <CalendarDays aria-hidden="true" /> CHECK OUT
              </span>
              <input
                name="departure"
                type="date"
                required
                aria-label="Check-out date"
              />
            </label>
            <label className="booking-field guest-field">
              <span className="booking-label">
                <Users aria-hidden="true" /> GUESTS
              </span>
              <select
                name="guests"
                defaultValue="2"
                aria-label="Number of guests"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8].map((count) => (
                  <option key={count} value={count}>
                    {count} {count === 1 ? "guest" : "guests"}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <Button
          className="booking-submit"
          type="submit"
          size="lg"
          disabled={
            branchesLoading ||
            pending ||
            !branchData?.branches.length ||
            (mode === "pool" && (!packages.length || !selectedPackage))
          }
        >
          {pending
            ? "Sending request…"
            : mode === "stay"
              ? "Check availability"
              : "Request a day-out booking"}{" "}
          <ArrowRight data-icon="inline-end" aria-hidden="true" />
        </Button>
      </form>
      {selectedPackage && estimate !== null && (
        <p className="package-price-estimate" aria-live="polite">
          Estimated total{" "}
          <strong>
            {currency(estimate.toFixed(2), selectedPackage.branch.currency)}
          </strong>
          {selectedPackage.packageType === "POOL"
            ? ` · ${durationHours} hour${durationHours === 1 ? "" : "s"}`
            : ""}{" "}
          · price confirmed by staff.
        </p>
      )}
      {packageError && mode === "pool" && (
        <p className="booking-feedback" role="alert">
          {packageError.message}
        </p>
      )}
      {bookingResult && (
        <div className="booking-confirmation" role="status">
          <p className="eyebrow">REQUEST SAVED</p>
          <strong>{bookingResult.packageName}</strong>
          <span>
            {bookingResult.bookingReference} · {bookingResult.visitDate} at{" "}
            {bookingResult.startTime} ·{" "}
            {currency(bookingResult.totalAmount, bookingResult.currency)}
          </span>
          <span>
            Status {bookingResult.status.replaceAll("_", " ")} · payment{" "}
            {bookingResult.paymentStatus.toLowerCase()}
          </span>
          <Link href="/account">
            View booking in your guest account <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      )}
      {message && (
        <p
          className="booking-feedback"
          role={needsAccount ? "alert" : "status"}
        >
          {message}
          {needsAccount && (
            <span>
              {" "}
              <Link href="/register">Create a guest account</Link> or{" "}
              <Link href="/admin/sign-in">sign in</Link>.
            </span>
          )}
        </p>
      )}
      {availabilityLoading && (
        <p className="booking-feedback" role="status">
          Checking live room inventory…
        </p>
      )}
      {availabilityError && (
        <p className="booking-feedback" role="alert">
          {availabilityError.message}
        </p>
      )}
      {search && availability && (
        <AvailabilityResults rooms={availability.rooms} search={search} />
      )}
      <p className="booking-footnote">
        Package prices, opening hours and capacity come from the local database.
        New requests remain pending until staff confirm them; payment is
        recorded offline by staff.
      </p>
    </div>
  );
}
