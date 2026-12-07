"use client";

import useSWR from "swr";
import { Star } from "lucide-react";

type Review = {
  rating: number;
  title: string | null;
  content: string;
  response: string | null;
  createdAt: string;
  branch: string;
  guestName: string;
};
type ReviewData = { average: number | null; count: number; reviews: Review[] };

const fetcher = async (url: string): Promise<ReviewData> => {
  const response = await fetch(url);
  const result = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(result.error ?? "Guest reviews could not be loaded.");
  return result;
};

function Rating({ value }: { value: number }) {
  return (
    <span
      className="public-review-rating"
      aria-label={`${value} out of 5 stars`}
    >
      {Array.from({ length: 5 }, (_, index) => (
        <Star
          key={index}
          aria-hidden="true"
          fill={index < value ? "currentColor" : "none"}
        />
      ))}
    </span>
  );
}

export function ReviewsSection() {
  const { data } = useSWR<ReviewData>("/api/reviews", fetcher, {
    revalidateOnFocus: false,
  });
  return (
    <section
      className="guest-reviews-section section-pad"
      aria-labelledby="guest-reviews-heading"
    >
      <div className="section-heading">
        <div>
          <p className="eyebrow">NOTES FROM OUR GUESTS</p>
          <h2 id="guest-reviews-heading">Good things, shared.</h2>
        </div>
        {data?.average !== null && data?.average !== undefined && (
          <p className="public-review-average">
            <strong>{data.average}</strong>
            <Rating value={Math.round(data.average)} />
            <span>
              {data.count} published review{data.count === 1 ? "" : "s"}
            </span>
          </p>
        )}
      </div>
      {data?.reviews.length ? (
        <div className="public-review-grid">
          {data.reviews.slice(0, 3).map((review, index) => (
            <article
              className="public-review-card"
              key={`${review.createdAt}-${index}`}
            >
              <Rating value={review.rating} />
              <h3>{review.title || "A stay to remember"}</h3>
              <blockquote>{review.content}</blockquote>
              <div>
                <strong>{review.guestName}</strong>
                <span>{review.branch}</span>
              </div>
              {review.response && (
                <p className="public-review-response">
                  <strong>Arden Villa:</strong> {review.response}
                </p>
              )}
            </article>
          ))}
        </div>
      ) : (
        <p className="public-review-empty">
          Verified guest reviews will appear here after the team approves them.
        </p>
      )}
    </section>
  );
}
