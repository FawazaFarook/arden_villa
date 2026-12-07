"use client";

import { useState, type FormEvent } from "react";
import useSWR from "swr";
import { CreditCard, RefreshCw, WalletCards } from "lucide-react";
import { Button } from "@/components/ui/button";

type Branch = { id: string; name: string; currency: string };
type OutstandingReservation = {
  id: string;
  branchId: string;
  branchName: string;
  bookingReference: string;
  guestName: string;
  due: string;
  currency: string;
};
type Refund = { amount: string; reason: string; refundedAt: string };
type Payment = {
  id: string;
  amount: string;
  currency: string;
  method: string;
  status: string;
  reference: string | null;
  notes: string | null;
  createdAt: string;
  paidAt: string | null;
  branch: { name: string };
  reservation: { bookingReference: string; guestName: string } | null;
  refunds: Refund[];
};
type LedgerData = {
  branches: Branch[];
  outstandingReservations: OutstandingReservation[];
  payments: Payment[];
};

const fetcher = async (url: string): Promise<LedgerData> => {
  const response = await fetch(url);
  const result = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(result.error ?? "Payment records could not be loaded.");
  return result;
};

function money(amount: number | string, currency: string) {
  return new Intl.NumberFormat("en-LK", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(Number(amount));
}

function PaymentCard({
  payment,
  canManage,
  onRefund,
}: {
  payment: Payment;
  canManage: boolean;
  onRefund: (
    paymentId: string,
    amount: string,
    reason: string,
    reference: string,
  ) => Promise<void>;
}) {
  const [showRefund, setShowRefund] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const refunded = payment.refunds.reduce(
    (sum, refund) => sum + Number(refund.amount),
    0,
  );
  const refundable = Math.max(0, Number(payment.amount) - refunded);

  async function submitRefund(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    try {
      await onRefund(
        payment.id,
        String(form.get("amount") ?? ""),
        String(form.get("reason") ?? ""),
        String(form.get("reference") ?? ""),
      );
      setMessage("Refund recorded in the local ledger.");
      setShowRefund(false);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Refund could not be recorded.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <article className="payment-card">
      <div className="payment-card__icon">
        <WalletCards aria-hidden="true" />
      </div>
      <div className="payment-card__body">
        <div className="payment-card__top">
          <div>
            <strong>
              {payment.reservation?.guestName ?? "Walk-in payment"}
            </strong>
            <small>
              {payment.reservation?.bookingReference ?? "No reservation linked"}{" "}
              · {payment.branch.name}
            </small>
          </div>
          <span
            className={`admin-status admin-status--${payment.status.toLowerCase()}`}
          >
            {payment.status.replaceAll("_", " ")}
          </span>
        </div>
        <div className="payment-card__meta">
          <span>{payment.method.replaceAll("_", " ")}</span>
          {payment.reference && <span>Ref. {payment.reference}</span>}
          <time dateTime={payment.createdAt}>
            {new Intl.DateTimeFormat("en-LK", {
              dateStyle: "medium",
              timeZone: "Asia/Colombo",
            }).format(new Date(payment.createdAt))}
          </time>
        </div>
        {payment.notes && (
          <p className="payment-card__notes">{payment.notes}</p>
        )}
        {payment.refunds.length > 0 && (
          <div className="payment-refund-history">
            {payment.refunds.map((refund, index) => (
              <p key={`${payment.id}-refund-${index}`}>
                Refund · {money(refund.amount, payment.currency)} ·{" "}
                {refund.reason}
              </p>
            ))}
          </div>
        )}
        <div className="payment-card__bottom">
          <strong>{money(payment.amount, payment.currency)}</strong>
          {canManage && refundable > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowRefund((value) => !value)}
            >
              {showRefund ? "Close refund" : "Record refund"}
            </Button>
          )}
        </div>
        {showRefund && (
          <form className="payment-refund-form" onSubmit={submitRefund}>
            <label>
              Refund amount
              <input
                name="amount"
                type="number"
                min="0.01"
                max={refundable.toFixed(2)}
                step="0.01"
                defaultValue={refundable.toFixed(2)}
                required
              />
            </label>
            <label>
              Reason
              <input name="reason" minLength={3} maxLength={500} required />
            </label>
            <label>
              Transfer reference (optional)
              <input name="reference" maxLength={120} />
            </label>
            <Button type="submit" disabled={pending}>
              {pending ? "Recording…" : "Save refund"}
            </Button>
          </form>
        )}
        {message && (
          <p className="payment-card__message" role="status">
            {message}
          </p>
        )}
      </div>
    </article>
  );
}

export function PaymentsPanel({ canManage }: { canManage: boolean }) {
  const { data, error, isLoading, mutate } = useSWR<LedgerData>(
    "/api/admin/payments",
    fetcher,
  );
  const [branchId, setBranchId] = useState("");
  const [reservationId, setReservationId] = useState("");
  const [amount, setAmount] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const activeBranchId = branchId || data?.branches[0]?.id || "";

  async function recordPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      const response = await fetch("/api/admin/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branchId: activeBranchId,
          reservationId:
            reservationId && !reservationId.includes(":")
              ? reservationId
              : undefined,
          packageReservationId: reservationId.startsWith("package:")
            ? reservationId.slice("package:".length)
            : undefined,
          eventReservationId: reservationId.startsWith("event:")
            ? reservationId.slice("event:".length)
            : undefined,
          amount: String(form.get("amount") ?? ""),
          method: form.get("method"),
          reference: form.get("reference"),
          notes: form.get("notes"),
          idempotencyKey: crypto.randomUUID(),
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(result.error ?? "Payment could not be recorded.");
      setMessage(
        "Payment recorded. Offline transfers should only be entered after staff have verified receipt.",
      );
      setAmount("");
      setReservationId("");
      formElement.reset();
      await mutate();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Payment could not be recorded.",
      );
    } finally {
      setPending(false);
    }
  }

  async function recordRefund(
    paymentId: string,
    refundAmount: string,
    reason: string,
    reference: string,
  ) {
    const response = await fetch(`/api/admin/payments/${paymentId}/refund`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        amount: refundAmount,
        reason,
        reference,
        idempotencyKey: crypto.randomUUID(),
      }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok)
      throw new Error(result.error ?? "Refund could not be recorded.");
    await mutate();
  }

  function selectReservation(value: string) {
    setReservationId(value);
    const selected = data?.outstandingReservations.find(
      (reservation) => reservation.id === value,
    );
    if (selected) {
      setBranchId(selected.branchId);
      setAmount(selected.due);
    }
  }

  return (
    <section
      className="admin-panel admin-list-panel payments-panel"
      aria-labelledby="payments-title"
    >
      <div className="admin-panel__heading admin-panel__heading--tools">
        <div>
          <p className="admin-eyebrow">LOCAL TRANSACTION RECORDS</p>
          <h2 id="payments-title">Payments & refunds</h2>
          <p>
            Record verified offline payments, partial balances, and refunds.
          </p>
        </div>
        <span className="payment-panel-icon">
          <CreditCard aria-hidden="true" />
        </span>
      </div>
      {canManage && (
        <form className="payment-entry-form" onSubmit={recordPayment}>
          <label>
            Link to reservation
            <select
              value={reservationId}
              onChange={(event) => selectReservation(event.target.value)}
            >
              <option value="">Walk-in or unlinked payment</option>
              {data?.outstandingReservations.map((reservation) => (
                <option key={reservation.id} value={reservation.id}>
                  {reservation.bookingReference} · {reservation.guestName} · due{" "}
                  {money(reservation.due, reservation.currency)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Branch
            <select
              value={activeBranchId}
              onChange={(event) => setBranchId(event.target.value)}
              required
              disabled={Boolean(reservationId) || !data?.branches.length}
            >
              {data?.branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Amount
            <input
              name="amount"
              type="number"
              min="0.01"
              max="9999999999.99"
              step="0.01"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              required
            />
          </label>
          <label>
            Payment method
            <select name="method" defaultValue="CASH">
              <option value="CASH">Cash</option>
              <option value="BANK_TRANSFER">Bank transfer — verified</option>
              <option value="OTHER">Other offline method</option>
            </select>
          </label>
          <label>
            Transaction reference
            <input name="reference" maxLength={120} />
          </label>
          <label>
            Staff notes
            <input name="notes" maxLength={1000} />
          </label>
          <div className="payment-entry-form__actions">
            <Button type="submit" disabled={pending || !data?.branches.length}>
              {pending ? "Recording…" : "Record payment"}
            </Button>
            <p>
              Arden Villa does not process card payments here. Bank transfers
              must be verified offline before recording.
            </p>
          </div>
        </form>
      )}
      {message && (
        <p className="admin-inline-notice" role="status">
          {message}
        </p>
      )}
      {error ? (
        <div className="admin-load-error" role="alert">
          <span>{error.message}</span>
          <Button variant="outline" size="sm" onClick={() => mutate()}>
            <RefreshCw data-icon="inline-start" />
            Retry
          </Button>
        </div>
      ) : isLoading ? (
        <div className="admin-loading">Loading payments…</div>
      ) : data?.payments.length ? (
        <div className="payment-ledger-list">
          {data.payments.map((payment) => (
            <PaymentCard
              key={payment.id}
              payment={payment}
              canManage={canManage}
              onRefund={recordRefund}
            />
          ))}
        </div>
      ) : (
        <div className="admin-empty-state">
          <span>
            <WalletCards aria-hidden="true" />
          </span>
          <strong>No payment records yet</strong>
          <p>
            Verified cash and bank receipts will appear here after staff record
            them.
          </p>
        </div>
      )}
      <p className="admin-list-footnote">
        Recording a payment is a staff-entered ledger action, not online payment
        processing. Refund entries are limited to the net amount recorded for
        each payment.
      </p>
    </section>
  );
}
