"use client";

import { useState, type FormEvent } from "react";
import useSWR from "swr";
import { CircleHelp, MessageSquareQuote, RefreshCw, Star } from "lucide-react";
import { Button } from "@/components/ui/button";

type Review = {
  id: string;
  branchId: string;
  rating: number;
  title: string | null;
  content: string;
  response: string | null;
  status: string;
  createdAt: string;
  guest: { fullName: string; email: string };
  branch: { name: string };
  reservation: {
    bookingReference: string;
    checkIn: string;
    checkOut: string;
  } | null;
};
type Data = {
  reviews: Review[];
  average: number | null;
  publishedCount: number;
};
const fetcher = async (url: string): Promise<Data> => {
  const response = await fetch(url);
  const result = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(result.error ?? "Reviews could not be loaded.");
  return result;
};

function ReviewCard({
  item,
  canManage,
  canDelete,
  pending,
  onUpdate,
  onDelete,
}: {
  item: Review;
  canManage: boolean;
  canDelete: boolean;
  pending: boolean;
  onUpdate: (
    id: string,
    body: { status?: string; response?: string },
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [responseText, setResponseText] = useState(item.response ?? "");
  const [message, setMessage] = useState("");
  async function update(body: { status?: string; response?: string }) {
    setMessage("");
    try {
      await onUpdate(item.id, body);
      setMessage("Review updated.");
    } catch (caught) {
      setMessage(
        caught instanceof Error
          ? caught.message
          : "Review could not be updated.",
      );
    }
  }
  function saveResponse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void update({ response: responseText });
  }
  return (
    <article className="admin-review-card">
      <div className="admin-review-card__top">
        <div>
          <div
            className="admin-review-stars"
            role="img"
            aria-label={`${item.rating} out of 5 stars`}
          >
            {Array.from({ length: 5 }, (_, index) => (
              <Star
                key={index}
                aria-hidden="true"
                fill={index < item.rating ? "currentColor" : "none"}
              />
            ))}
          </div>
          <strong>{item.title || "Guest review"}</strong>
        </div>
        <span
          className={`admin-status admin-status--${item.status.toLowerCase()}`}
        >
          {item.status}
        </span>
      </div>
      <p>{item.content}</p>
      <small>
        {item.guest.fullName} · {item.guest.email} · {item.branch.name}
        {item.reservation ? ` · ${item.reservation.bookingReference}` : ""}
      </small>
      {canManage && (
        <form className="admin-review-response" onSubmit={saveResponse}>
          <label htmlFor={`review-response-${item.id}`}>Public response</label>
          <textarea
            id={`review-response-${item.id}`}
            rows={2}
            maxLength={2000}
            value={responseText}
            onChange={(event) => setResponseText(event.target.value)}
          />
          <Button type="submit" size="sm" variant="outline" disabled={pending}>
            Save response
          </Button>
        </form>
      )}
      <div className="admin-row-actions">
        {canManage && item.status !== "PUBLISHED" && (
          <Button
            size="sm"
            disabled={pending}
            onClick={() => update({ status: "PUBLISHED" })}
          >
            Publish
          </Button>
        )}
        {canManage && item.status !== "HIDDEN" && (
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => update({ status: "HIDDEN" })}
          >
            Hide
          </Button>
        )}
        {canDelete && (
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() => onDelete(item.id)}
          >
            Remove
          </Button>
        )}
        {message && <small role="status">{message}</small>}
      </div>
    </article>
  );
}

export function ReviewModerationPanel({
  canManage,
  canDelete,
}: {
  canManage: boolean;
  canDelete: boolean;
}) {
  const { data, error, isLoading, mutate } = useSWR<Data>(
    "/api/admin/reviews",
    fetcher,
  );
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function updateReview(
    id: string,
    body: { status?: string; response?: string },
  ) {
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/reviews/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(result.error ?? "Review could not be updated.");
      await mutate();
    } finally {
      setPending(false);
    }
  }
  async function deleteReview(id: string) {
    if (!window.confirm("Remove this review permanently?")) return;
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/reviews/${id}`, {
        method: "DELETE",
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(result.error ?? "Review could not be removed.");
      setMessage("Review removed.");
      await mutate();
    } catch (caught) {
      setMessage(
        caught instanceof Error
          ? caught.message
          : "Review could not be removed.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <section
      className="admin-panel admin-list-panel"
      aria-labelledby="reviews-title"
    >
      <div className="admin-panel__heading admin-panel__heading--tools">
        <div>
          <p className="admin-eyebrow">GUEST EXPERIENCE</p>
          <h2 id="reviews-title">Reviews</h2>
          <p>
            Moderate verified guest feedback and reply on behalf of Arden Villa.
          </p>
        </div>
        <div className="admin-review-average">
          <strong>{data?.average ?? "—"}</strong>
          <span>{data?.publishedCount ?? 0} published</span>
        </div>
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
        <div className="admin-loading">Loading reviews…</div>
      ) : data?.reviews.length ? (
        <div className="admin-review-list">
          {data.reviews.map((item) => (
            <ReviewCard
              key={item.id}
              item={item}
              canManage={canManage}
              canDelete={canDelete}
              pending={pending}
              onUpdate={updateReview}
              onDelete={deleteReview}
            />
          ))}
        </div>
      ) : (
        <div className="admin-empty-state">
          <span>
            <MessageSquareQuote aria-hidden="true" />
          </span>
          <strong>No guest reviews</strong>
          <p>Verified stay reviews will appear here for moderation.</p>
        </div>
      )}
      {!canManage && (
        <p className="admin-list-footnote">
          Review moderation is limited to staff with operational access.
        </p>
      )}
    </section>
  );
}
