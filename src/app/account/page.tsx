import Link from "next/link";
import { Prisma } from "@prisma/client";
import { CalendarDays, CircleUserRound, Waves } from "lucide-react";
import { GuestProfileForm } from "@/components/account/guest-profile-form";
import { GuestReservationActions } from "@/components/account/guest-reservation-actions";
import { GuestReviews } from "@/components/account/guest-reviews";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const metadata = {
  title: "Your Arden Villa account",
  robots: { index: false, follow: false },
};

function dateLabel(date: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Colombo",
  }).format(date);
}

export default async function GuestAccountPage() {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return (
      <main className="admin-entry">
        <section className="admin-entry-card">
          <span className="admin-entry-mark">
            <CircleUserRound aria-hidden="true" />
          </span>
          <p className="admin-eyebrow">GUEST ACCOUNT</p>
          <h1>Your stays, in one place.</h1>
          <p>
            Sign in to see reservation details saved to your local Arden Villa
            database.
          </p>
          <Link className="admin-entry-link" href="/admin/sign-in">
            Sign in <span aria-hidden="true">→</span>
          </Link>
          <Link className="admin-entry-back" href="/register">
            Create an account
          </Link>
          <Link className="admin-entry-back" href="/">
            Back to the public site
          </Link>
        </section>
      </main>
    );
  if (user.role !== "CUSTOMER")
    return (
      <main className="admin-entry">
        <section className="admin-entry-card">
          <p className="admin-eyebrow">TEAM ACCOUNT</p>
          <h1>You&apos;re signed in as staff.</h1>
          <p>Use the operations workspace to manage Arden Villa.</p>
          <Link className="admin-entry-link" href="/admin">
            Open operations <span aria-hidden="true">→</span>
          </Link>
        </section>
      </main>
    );

  const [reservations, packageReservations, eventReservations, guestProfile] =
    await Promise.all([
      prisma.reservation
        .findMany({
          where: { guestId: user.id },
          orderBy: { checkIn: "desc" },
          take: 30,
          include: {
            branch: { select: { name: true, city: true } },
            rooms: {
              include: {
                room: {
                  select: {
                    roomNumber: true,
                    category: { select: { name: true } },
                  },
                },
              },
            },
            cancellation: { select: { id: true } },
          },
        })
        .catch(() => []),
      prisma.packageReservation
        .findMany({
          where: { guestId: user.id },
          orderBy: { visitDate: "desc" },
          take: 30,
          include: {
            package: { select: { name: true } },
            branch: { select: { name: true, currency: true } },
            payments: { include: { refunds: { select: { amount: true } } } },
          },
        })
        .catch(() => []),
      prisma.eventReservation
        .findMany({
          where: { guestId: user.id },
          orderBy: { startsAt: "desc" },
          take: 30,
          include: {
            venue: { select: { name: true } },
            branch: { select: { name: true, currency: true } },
            payments: { include: { refunds: { select: { amount: true } } } },
          },
        })
        .catch(() => []),
      prisma.guestProfile
        .findUnique({
          where: { userId: user.id },
          select: { marketingConsent: true },
        })
        .catch(() => null),
    ]);

  const packageCards = packageReservations.map((reservation) => {
    const paid = reservation.payments.reduce((sum, payment) => {
      if (!["PAID", "PARTIALLY_REFUNDED"].includes(payment.status)) return sum;
      const refunded = payment.refunds.reduce(
        (refundSum, refund) => refundSum.plus(refund.amount),
        new Prisma.Decimal(0),
      );
      return sum.plus(payment.amount.minus(refunded));
    }, new Prisma.Decimal(0));
    const due = new Prisma.Decimal(reservation.totalAmount)
      .minus(paid)
      .toDecimalPlaces(2);
    return {
      reservation,
      due: due.toString(),
      paymentStatus: due.lte(0)
        ? "PAID"
        : paid.gt(0)
          ? "PARTIALLY_PAID"
          : "UNPAID",
    };
  });
  const eventCards = eventReservations.map((reservation) => {
    const paid = reservation.payments.reduce((sum, payment) => {
      if (!["PAID", "PARTIALLY_REFUNDED"].includes(payment.status)) return sum;
      const refunded = payment.refunds.reduce(
        (refundSum, refund) => refundSum.plus(refund.amount),
        new Prisma.Decimal(0),
      );
      return sum.plus(payment.amount.minus(refunded));
    }, new Prisma.Decimal(0));
    const due = reservation.quotedPrice
      ? new Prisma.Decimal(reservation.quotedPrice)
          .minus(paid)
          .toDecimalPlaces(2)
      : null;
    const paymentStatus =
      due === null
        ? "UNQUOTED"
        : due.lte(0)
          ? "PAID"
          : paid.gt(0)
            ? "PARTIALLY_PAID"
            : "UNPAID";
    return { reservation, due: due?.toString() ?? null, paymentStatus };
  });

  return (
    <main className="guest-account-page">
      <header className="guest-account-header">
        <Link className="brand" href="/" aria-label="Arden Villa home">
          <span className="brand-mark" aria-hidden="true">
            A
          </span>
          <span className="brand-copy">
            <span className="brand-name">ARDEN VILLA</span>
            <span className="brand-caption">GUEST ACCOUNT</span>
          </span>
        </Link>
        <Link className="guest-account-home" href="/">
          Return to the villa
        </Link>
      </header>
      <section className="guest-account-content">
        <p className="admin-eyebrow">YOUR ARDEN</p>
        <h1>Welcome, {user.fullName.split(" ")[0]}.</h1>
        <p className="guest-account-intro">
          Reservation details saved to your local account.
        </p>
        <GuestProfileForm
          fullName={user.fullName}
          email={user.email}
          phone={user.phone}
          marketingConsent={guestProfile?.marketingConsent ?? false}
        />
        <GuestReviews />
        {reservations.length > 0 && (
          <div className="guest-reservation-list">
            {reservations.map((reservation) => (
              <article className="guest-reservation-card" key={reservation.id}>
                <div className="guest-reservation-date">
                  <CalendarDays aria-hidden="true" />
                  <span>
                    {dateLabel(reservation.checkIn)}
                    <small>CHECK IN</small>
                  </span>
                  <span aria-hidden="true">→</span>
                  <span>
                    {dateLabel(reservation.checkOut)}
                    <small>CHECK OUT</small>
                  </span>
                </div>
                <div className="guest-reservation-details">
                  <span
                    className={`admin-status admin-status--${reservation.status.toLowerCase()}`}
                  >
                    {reservation.status.replaceAll("_", " ")}
                  </span>
                  <strong>{reservation.branch.name}</strong>
                  <small>
                    {reservation.branch.city} · {reservation.bookingReference}
                  </small>
                  {reservation.rooms.map(({ room }) => (
                    <small key={room.roomNumber}>
                      {room.category.name} · Room {room.roomNumber}
                    </small>
                  ))}
                  <GuestReservationActions
                    reservationId={reservation.id}
                    canRequest={["PENDING", "CONFIRMED"].includes(
                      reservation.status,
                    )}
                    alreadyRequested={Boolean(reservation.cancellation)}
                  />
                </div>
              </article>
            ))}
          </div>
        )}
        {packageCards.length > 0 && (
          <section
            className="guest-package-history"
            aria-labelledby="guest-package-title"
          >
            <div className="guest-package-history__heading">
              <div>
                <p className="admin-eyebrow">POOL & DAY-OUT</p>
                <h2 id="guest-package-title">Your package bookings</h2>
              </div>
              <Waves aria-hidden="true" />
            </div>
            <div className="guest-package-list">
              {packageCards.map(({ reservation, due, paymentStatus }) => (
                <article className="guest-package-card" key={reservation.id}>
                  <div>
                    <span
                      className={`admin-status admin-status--${reservation.status.toLowerCase()}`}
                    >
                      {reservation.status.replaceAll("_", " ")}
                    </span>
                    <span
                      className={`admin-status admin-status--${paymentStatus.toLowerCase()}`}
                    >
                      {paymentStatus.replaceAll("_", " ")}
                    </span>
                  </div>
                  <strong>{reservation.package.name}</strong>
                  <small>
                    {reservation.branch.name} ·{" "}
                    {dateLabel(reservation.visitDate)} at{" "}
                    {reservation.startTime} · {reservation.durationHours} hour
                    {reservation.durationHours === 1 ? "" : "s"}
                  </small>
                  <small>
                    {reservation.adults} adult
                    {reservation.adults === 1 ? "" : "s"}
                    {reservation.children
                      ? ` · ${reservation.children} child${reservation.children === 1 ? "" : "ren"}`
                      : ""}{" "}
                    · Ref. PD-{reservation.id.slice(-8).toUpperCase()}
                  </small>
                  <div className="guest-package-card__amount">
                    <span>
                      Total{" "}
                      {new Intl.NumberFormat("en-LK", {
                        style: "currency",
                        currency: reservation.branch.currency,
                        maximumFractionDigits: 2,
                      }).format(Number(reservation.totalAmount))}
                    </span>
                    <strong>
                      {Number(due) > 0
                        ? `${new Intl.NumberFormat("en-LK", { style: "currency", currency: reservation.branch.currency, maximumFractionDigits: 2 }).format(Number(due))} due`
                        : "Paid in full"}
                    </strong>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}
        {eventCards.length > 0 && (
          <section
            className="guest-package-history"
            aria-labelledby="guest-event-title"
          >
            <div className="guest-package-history__heading">
              <div>
                <p className="admin-eyebrow">GATHERINGS & OCCASIONS</p>
                <h2 id="guest-event-title">Your event inquiries</h2>
              </div>
              <CalendarDays aria-hidden="true" />
            </div>
            <div className="guest-package-list">
              {eventCards.map(({ reservation, due, paymentStatus }) => (
                <article className="guest-package-card" key={reservation.id}>
                  <div>
                    <span
                      className={`admin-status admin-status--${reservation.status.toLowerCase()}`}
                    >
                      {reservation.status.replaceAll("_", " ")}
                    </span>
                    <span
                      className={`admin-status admin-status--${paymentStatus.toLowerCase()}`}
                    >
                      {paymentStatus.replaceAll("_", " ")}
                    </span>
                  </div>
                  <strong>{reservation.title}</strong>
                  <small>
                    {reservation.venue.name} · {reservation.branch.name}
                  </small>
                  <small>
                    {new Intl.DateTimeFormat("en-LK", {
                      dateStyle: "medium",
                      timeStyle: "short",
                      timeZone: "Asia/Colombo",
                    }).format(reservation.startsAt)}{" "}
                    –{" "}
                    {new Intl.DateTimeFormat("en-LK", {
                      dateStyle: "medium",
                      timeStyle: "short",
                      timeZone: "Asia/Colombo",
                    }).format(reservation.endsAt)}{" "}
                    · {reservation.guestCount} guests
                  </small>
                  <small>
                    Ref. EV-{reservation.id.slice(-8).toUpperCase()}
                  </small>
                  <div className="guest-package-card__amount">
                    <span>
                      Quote{" "}
                      {reservation.quotedPrice
                        ? new Intl.NumberFormat("en-LK", {
                            style: "currency",
                            currency: reservation.branch.currency,
                            maximumFractionDigits: 2,
                          }).format(Number(reservation.quotedPrice))
                        : "pending"}
                    </span>
                    <strong>
                      {due && Number(due) > 0
                        ? `${new Intl.NumberFormat("en-LK", { style: "currency", currency: reservation.branch.currency, maximumFractionDigits: 2 }).format(Number(due))} due`
                        : due
                          ? "Paid in full"
                          : "Quote pending"}
                    </strong>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}
        {!reservations.length && !packageCards.length && !eventCards.length && (
          <div className="guest-account-empty">
            <CalendarDays aria-hidden="true" />
            <strong>No reservation details yet</strong>
            <p>
              Once a reservation is saved to your account, its dates and branch
              will appear here.
            </p>
            <Link href="/#plan">Explore a visit</Link>
          </div>
        )}
      </section>
    </main>
  );
}
