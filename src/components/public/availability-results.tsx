"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import useSWRMutation from "swr/mutation";
import { ArrowRight, BedDouble, CheckCircle2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";

type AvailableRoom = {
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
};

type Reservation = {
  id: string;
  bookingReference: string;
  status: string;
  totalAmount: string;
  currency: string;
};
type Search = {
  branchId: string;
  checkIn: string;
  checkOut: string;
  guests: number;
};

class RequestError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function createReservation(
  url: string,
  { arg }: { arg: Search & { roomId: string; idempotencyKey: string } },
): Promise<Reservation> {
  const { roomId, idempotencyKey, ...details } = arg;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify({ ...details, adults: details.guests, children: 0 }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new RequestError(
      result.error ?? "Could not request this stay.",
      response.status,
    );
  return result.reservation as Reservation;
}

function money(value: string, currency: string) {
  return new Intl.NumberFormat("en-LK", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(Number(value));
}

export function AvailabilityResults({
  rooms,
  search,
}: {
  rooms: AvailableRoom[];
  search: Search;
}) {
  const [reservation, setReservation] = useState<Reservation | null>(null);
  const [notice, setNotice] = useState("");
  const keys = useRef(new Map<string, string>());
  const { trigger, isMutating } = useSWRMutation(
    "/api/reservations",
    createReservation,
  );

  async function reserve(room: AvailableRoom) {
    setNotice("");
    const key = `${room.id}:${search.checkIn}:${search.checkOut}`;
    let idempotencyKey = keys.current.get(key);
    if (!idempotencyKey) {
      idempotencyKey = crypto.randomUUID();
      keys.current.set(key, idempotencyKey);
    }
    try {
      const result = await trigger({
        ...search,
        roomId: room.id,
        idempotencyKey,
      });
      setReservation(result);
      setNotice(
        "Your reservation request is saved. The Arden Villa team must confirm it; no payment has been taken.",
      );
    } catch (error) {
      if (error instanceof RequestError && error.status === 401) {
        setNotice(
          "Sign in or create a guest account before requesting this stay.",
        );
      } else {
        setNotice(
          error instanceof Error
            ? error.message
            : "Could not request this stay.",
        );
      }
    }
  }

  if (reservation) {
    return (
      <section
        className="booking-results booking-results--success"
        aria-live="polite"
        aria-label="Reservation request status"
      >
        <CheckCircle2 aria-hidden="true" />
        <div>
          <p className="eyebrow">REQUEST SAVED</p>
          <h3>{reservation.bookingReference}</h3>
          <p>
            Your stay request is{" "}
            <strong>{reservation.status.toLowerCase()}</strong>. The property
            team must confirm it; payment is not collected online.
          </p>
          <Link href="/account">
            View guest account <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="booking-results" aria-label="Available stays">
      <div className="booking-results__heading">
        <div>
          <p className="eyebrow">LIVE ROOM INVENTORY</p>
          <h3>
            {rooms.length
              ? `${rooms.length} ${rooms.length === 1 ? "stay" : "stays"} to explore`
              : "No rooms available for those dates"}
          </h3>
        </div>
        <p>
          {search.checkIn} — {search.checkOut}
        </p>
      </div>
      {rooms.length ? (
        <div className="booking-room-list">
          {rooms.map((room) => (
            <article className="booking-room-card" key={room.id}>
              <span className="booking-room-card__icon">
                <BedDouble aria-hidden="true" />
              </span>
              <div className="booking-room-card__details">
                <span className="eyebrow">
                  {room.category.bedConfiguration ?? "PRIVATE STAY"}
                </span>
                <h4>{room.name || room.category.name}</h4>
                <p>
                  {room.category.description || "A private Arden Villa room."}
                </p>
                <small>
                  <Users aria-hidden="true" /> Up to{" "}
                  {room.maxOccupancy ?? room.category.maxOccupancy} guests
                </small>
              </div>
              <div className="booking-room-card__action">
                <strong>{money(room.totalAmount, room.currency)}</strong>
                <small>Stay total · taxes included if configured</small>
                <Button
                  size="sm"
                  onClick={() => reserve(room)}
                  disabled={isMutating}
                >
                  {isMutating ? "Saving…" : "Request this stay"}{" "}
                  <ArrowRight data-icon="inline-end" aria-hidden="true" />
                </Button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <p className="booking-results__empty">
          Try different dates or another branch. Availability reflects active
          room and reservation records.
        </p>
      )}
      {notice && (
        <p className="booking-results__notice" role="status" aria-live="polite">
          {notice}
          {notice.includes("guest account") && (
            <span>
              {" "}
              <Link href="/admin/sign-in">Sign in</Link> ·{" "}
              <Link href="/register">Create account</Link>
            </span>
          )}
        </p>
      )}
    </section>
  );
}
