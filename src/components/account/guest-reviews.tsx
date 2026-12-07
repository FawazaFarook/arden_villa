"use client";

import { useState, type FormEvent } from "react";
import useSWR from "swr";
import { Button } from "@/components/ui/button";

type Review = {
  id: string;
  rating: number;
  title: string | null;
  content: string;
  response: string | null;
  status: string;
  createdAt: string;
  branch: { name: string };
  reservation: { id: string; bookingReference: string } | null;
};
type EligibleStay = {
  id: string;
  bookingReference: string;
  checkOut: string;
  branch: { name: string };
};
type ReviewData = { reviews: Review[]; eligibleReservations: EligibleStay[] };

const fetcher = async (url: string): Promise<ReviewData> => {
  const response = await fetch(url);
  const result = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(result.error ?? "Your reviews could not be loaded.");
  return result;
};

function ReviewForm({
  reservationId,
  review,
  onSaved,
}: {
  reservationId: string;
  review?: Review;
  onSaved: () => Promise<unknown>;
}) {
  const [editing, setEditing] = useState(!review);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(
        review ? `/api/account/reviews/${review.id}` : "/api/reviews",
        {
          method: review ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            reservationId,
            rating: Number(form.get("rating")),
            title: form.get("title"),
            content: form.get("content"),
          }),
        },
      );
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(result.error ?? "Your review could not be saved.");
      setMessage(review ? "Review updated." : "Review submitted for approval.");
      setEditing(false);
      await onSaved();
    } catch (caught) {
      setMessage(
        caught instanceof Error
          ? caught.message
          : "Your review could not be saved.",
      );
    } finally {
      setPending(false);
    }
  }

  if (!editing && review)
    return (
      <div className="guest-review-form__saved">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setEditing(true)}
        >
          Edit pending review
        </Button>
        {message && (
          <p className="guest-review-form__message" role="status">
            {message}
          </p>
        )}
      </div>
    );
  return (
    <form className="guest-review-form" onSubmit={submit}>
      <label>
        Rating
        <select name="rating" defaultValue={review?.rating ?? 5}>
          {[5, 4, 3, 2, 1].map((rating) => (
            <option key={rating} value={rating}>
              {rating} / 5
            </option>
          ))}
        </select>
      </label>
      <label>
        Title (optional)
        <input
          name="title"
          maxLength={120}
          defaultValue={review?.title ?? ""}
        />
      </label>
      <label className="guest-review-form__wide">
        Your stay
        <textarea
          name="content"
          minLength={10}
          maxLength={2000}
          rows={3}
          defaultValue={review?.content ?? ""}
          required
        />
      </label>
      <div className="guest-review-form__actions">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Saving…" : review ? "Save review" : "Submit review"}
        </Button>
        {review && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setEditing(false)}
          >
            Cancel
          </Button>
        )}
      </div>
      {message && (
        <p className="guest-review-form__message" role="status">
          {message}
        </p>
      )}
    </form>
  );
}

export function GuestReviews() {
  const { data, error, isLoading, mutate } = useSWR<ReviewData>(
    "/api/account/reviews",
    fetcher,
  );
  return (
    <section className="guest-reviews" aria-labelledby="guest-reviews-title">
      <div className="guest-package-history__heading">
        <div>
          <p className="admin-eyebrow">YOUR FEEDBACK</p>
          <h2 id="guest-reviews-title">Stay reviews</h2>
        </div>
      </div>
      {error ? (
        <p className="admin-form-error" role="alert">
          {error.message}
        </p>
      ) : isLoading ? (
        <p className="admin-loading">Loading your reviews…</p>
      ) : (
        <>
          {data?.eligibleReservations.map((stay) => (
            <article className="guest-review-card" key={stay.id}>
              <div>
                <strong>{stay.branch.name}</strong>
                <small>
                  {stay.bookingReference} · Checked out{" "}
                  {new Intl.DateTimeFormat("en-LK", {
                    dateStyle: "medium",
                    timeZone: "Asia/Colombo",
                  }).format(new Date(`${stay.checkOut}T00:00:00.000Z`))}
                </small>
              </div>
              <ReviewForm reservationId={stay.id} onSaved={mutate} />
            </article>
          ))}
          {data?.reviews.map((review) => (
            <article className="guest-review-card" key={review.id}>
              <div className="guest-review-card__heading">
                <div>
                  <strong>{review.title || `${review.rating} out of 5`}</strong>
                  <small>
                    {review.branch.name} ·{" "}
                    {review.reservation?.bookingReference ?? "Stay review"}
                  </small>
                </div>
                <span
                  className={`admin-status admin-status--${review.status.toLowerCase()}`}
                >
                  {review.status.toLowerCase()}
                </span>
              </div>
              <p>{review.content}</p>
              {review.response && (
                <p className="guest-review-card__response">
                  <strong>Arden Villa:</strong> {review.response}
                </p>
              )}
              {review.status === "PENDING" && (
                <ReviewForm
                  reservationId={review.reservation?.id ?? ""}
                  review={review}
                  onSaved={mutate}
                />
              )}
            </article>
          ))}
          {!data?.reviews.length && !data?.eligibleReservations.length && (
            <p className="guest-account-intro">
              Completed stays will appear here when they are ready for a
              verified review.
            </p>
          )}
        </>
      )}
    </section>
  );
}
