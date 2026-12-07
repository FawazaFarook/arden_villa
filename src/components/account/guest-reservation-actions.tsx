"use client";

import { useState, type FormEvent } from "react";

type Props = {
  reservationId: string;
  canRequest: boolean;
  alreadyRequested: boolean;
};

export function GuestReservationActions({
  reservationId,
  canRequest,
  alreadyRequested,
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState(
    alreadyRequested
      ? "Your cancellation request is awaiting review by the property team."
      : "",
  );

  async function requestCancellation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch(
        `/api/account/reservations/${reservationId}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: form.get("reason") }),
        },
      );
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(result.error ?? "Your request could not be submitted.");
      setMessage(
        "Your cancellation request is awaiting review by the property team.",
      );
      setExpanded(false);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Your request could not be submitted.",
      );
    } finally {
      setPending(false);
    }
  }

  if (!canRequest) return null;

  return (
    <div className="guest-reservation-actions">
      {!alreadyRequested && (
        <button
          className="guest-cancel-toggle"
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? "Keep this request" : "Request cancellation"}
        </button>
      )}
      {expanded && (
        <form onSubmit={requestCancellation}>
          <label htmlFor={`cancel-reason-${reservationId}`}>
            Reason for your request
          </label>
          <textarea
            id={`cancel-reason-${reservationId}`}
            name="reason"
            minLength={5}
            maxLength={500}
            required
            rows={3}
          />
          <button type="submit" disabled={pending}>
            {pending ? "Sending…" : "Send request"}
          </button>
        </form>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
