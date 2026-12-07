"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import useSWR from "swr";
import { ArrowRight, CalendarDays, MapPin, Users } from "lucide-react";
import { Button } from "@/components/ui/button";

type Branch = { id: string; name: string; currency: string };
type Venue = {
  id: string;
  branchId: string;
  branch: Branch;
  name: string;
  description: string | null;
  capacity: number;
  hourlyRate: string | null;
  halfDayRate: string | null;
  fullDayRate: string | null;
};
type Catalog = { branches?: Branch[]; venues?: Venue[] };
type InquiryResult = {
  id: string;
  venueName: string;
  title: string;
  status: string;
  quotedPrice: string | null;
  currency: string;
};

const fetcher = async (url: string): Promise<Catalog> => {
  const response = await fetch(url);
  const result = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(result.error ?? "Event venues could not be loaded.");
  return result;
};

function money(value: string | null, currency: string) {
  if (!value) return null;
  return new Intl.NumberFormat("en-LK", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(Number(value));
}

export function EventInquiryForm() {
  const [branchId, setBranchId] = useState("");
  const [venueId, setVenueId] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [needsAccount, setNeedsAccount] = useState(false);
  const [result, setResult] = useState<InquiryResult | null>(null);
  const idempotencyKey = useRef<string | null>(null);
  const {
    data: branchData,
    error: branchError,
    isLoading: branchesLoading,
  } = useSWR<Catalog>("/api/branches", fetcher, { revalidateOnFocus: false });
  const venueKey = branchId
    ? `/api/event-venues?branchId=${encodeURIComponent(branchId)}`
    : null;
  const {
    data: venueData,
    error: venueError,
    isLoading: venuesLoading,
  } = useSWR<Catalog>(venueKey, fetcher, { revalidateOnFocus: false });
  const venues = venueData?.venues ?? [];
  const selectedVenue = venues.find((venue) => venue.id === venueId);

  async function submitInquiry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const startDate = String(form.get("startDate") ?? "");
    const startTime = String(form.get("startTime") ?? "");
    const endDate = String(form.get("endDate") ?? "");
    const endTime = String(form.get("endTime") ?? "");
    const startsAt = new Date(`${startDate}T${startTime}:00+05:30`);
    const endsAt = new Date(`${endDate}T${endTime}:00+05:30`);
    if (!Number.isFinite(startsAt.getTime()) || endsAt <= startsAt) {
      setMessage("Choose an end time after the event start.");
      return;
    }

    setPending(true);
    setMessage("");
    setNeedsAccount(false);
    try {
      idempotencyKey.current ??= crypto.randomUUID();
      const response = await fetch("/api/event-inquiries", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey.current,
        },
        body: JSON.stringify({
          venueId,
          title: form.get("title"),
          eventType: form.get("eventType"),
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
          guestCount: Number(form.get("guestCount")),
          notes: form.get("notes"),
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setNeedsAccount(response.status === 401);
        throw new Error(
          payload.error ?? "Your event inquiry could not be sent.",
        );
      }
      idempotencyKey.current = null;
      setResult(payload.reservation as InquiryResult);
      setMessage(
        "Your inquiry is saved. The Arden Villa team will follow up with a quote.",
      );
      event.currentTarget.reset();
      setVenueId("");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Your event inquiry could not be sent.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="public-event-card">
      {result ? (
        <div className="public-event-success" role="status">
          <span className="public-event-success__mark">A</span>
          <p className="eyebrow">REQUEST RECEIVED</p>
          <h3>Let&apos;s make it a gathering.</h3>
          <p>
            {result.title} at {result.venueName} is saved as an inquiry. Quote
            and payment are pending staff review.
          </p>
          <div className="public-event-success__meta">
            <span>
              Reference <strong>EV-{result.id.slice(-8).toUpperCase()}</strong>
            </span>
            <span>
              Status <strong>{result.status}</strong>
            </span>
            {result.quotedPrice && (
              <span>
                Quote{" "}
                <strong>{money(result.quotedPrice, result.currency)}</strong>
              </span>
            )}
          </div>
          <Link href="/account">
            View your guest account <ArrowRight aria-hidden="true" />
          </Link>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setResult(null);
              setMessage("");
              idempotencyKey.current = null;
            }}
          >
            Request another event
          </Button>
        </div>
      ) : (
        <>
          <div className="public-event-card__intro">
            <p className="eyebrow">A PLACE FOR YOUR PEOPLE</p>
            <h3>Tell us what you&apos;re celebrating.</h3>
            <p>
              Share a few details and our team will confirm venue availability
              and prepare a quote.
            </p>
          </div>
          <form
            className="public-event-form"
            onChange={() => {
              idempotencyKey.current = null;
            }}
            onSubmit={submitInquiry}
          >
            <label>
              <span>
                <MapPin aria-hidden="true" /> LOCATION
              </span>
              <select
                name="branchId"
                value={branchId}
                onChange={(event) => {
                  setBranchId(event.target.value);
                  setVenueId("");
                  setMessage("");
                }}
                required
              >
                <option value="" disabled>
                  {branchesLoading ? "Loading locations…" : "Choose a location"}
                </option>
                {branchData?.branches?.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>
                <MapPin aria-hidden="true" /> VENUE
              </span>
              <select
                name="venueId"
                value={venueId}
                onChange={(event) => setVenueId(event.target.value)}
                required
                disabled={!branchId || venuesLoading}
              >
                <option value="" disabled>
                  {venuesLoading ? "Loading venues…" : "Choose a venue"}
                </option>
                {venues.map((venue) => (
                  <option key={venue.id} value={venue.id}>
                    {venue.name} · up to {venue.capacity}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>EVENT TITLE</span>
              <input
                name="title"
                minLength={2}
                maxLength={120}
                placeholder="A birthday, a family lunch…"
                required
              />
            </label>
            <label>
              <span>OCCASION</span>
              <select name="eventType" defaultValue="BIRTHDAY">
                <option value="BIRTHDAY">Birthday party</option>
                <option value="PRIVATE_GATHERING">Private gathering</option>
                <option value="FAMILY">Family event</option>
                <option value="CORPORATE">Corporate event</option>
                <option value="SPECIAL_OCCASION">Special occasion</option>
              </select>
            </label>
            <label>
              <span>
                <CalendarDays aria-hidden="true" /> START DATE & TIME
              </span>
              <div className="public-event-form__datetime">
                <input name="startDate" type="date" required />
                <input
                  name="startTime"
                  type="time"
                  defaultValue="14:00"
                  required
                />
              </div>
            </label>
            <label>
              <span>
                <CalendarDays aria-hidden="true" /> END DATE & TIME
              </span>
              <div className="public-event-form__datetime">
                <input name="endDate" type="date" required />
                <input
                  name="endTime"
                  type="time"
                  defaultValue="18:00"
                  required
                />
              </div>
            </label>
            <label>
              <span>
                <Users aria-hidden="true" /> EXPECTED GUESTS
              </span>
              <input
                name="guestCount"
                type="number"
                min="1"
                max={selectedVenue?.capacity ?? 500}
                defaultValue="10"
                required
              />
            </label>
            <label className="public-event-form__wide">
              <span>NOTES FOR OUR TEAM (OPTIONAL)</span>
              <textarea
                name="notes"
                rows={3}
                maxLength={1500}
                placeholder="Timing, accessibility needs, or details to help us plan."
              />
            </label>
            {branchError && (
              <p className="public-event-form__notice" role="alert">
                {branchError.message}
              </p>
            )}
            {venueError && (
              <p className="public-event-form__notice" role="alert">
                {venueError.message}
              </p>
            )}
            {message && (
              <p
                className="public-event-form__notice"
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
            <div className="public-event-form__footer">
              <p>
                {selectedVenue
                  ? `Capacity ${selectedVenue.capacity}. ${[selectedVenue.hourlyRate && money(selectedVenue.hourlyRate, selectedVenue.branch.currency), selectedVenue.halfDayRate && `half day ${money(selectedVenue.halfDayRate, selectedVenue.branch.currency)}`, selectedVenue.fullDayRate && `full day ${money(selectedVenue.fullDayRate, selectedVenue.branch.currency)}`].filter(Boolean).join(" · ")}. Final pricing is confirmed by the team.`
                  : "Event pricing is confirmed by the Arden Villa team after they review your inquiry."}
              </p>
              <Button
                type="submit"
                disabled={
                  pending || !branchData?.branches?.length || !venues.length
                }
              >
                {pending ? "Sending…" : "Request an event quote"}{" "}
                <ArrowRight data-icon="inline-end" aria-hidden="true" />
              </Button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
