"use client";

import { useState, type FormEvent } from "react";
import useSWR from "swr";
import { CircleHelp, ReceiptText, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

type Branch = { id: string; name: string; currency: string };
type Expense = {
  id: string;
  branchId: string;
  category: string;
  description: string;
  amount: string;
  currency: string;
  receiptUrl: string | null;
  status: string;
  incurredAt: string;
  submittedAt: string | null;
  approvedAt: string | null;
  branch: { name: string; currency: string };
  submittedBy: { fullName: string };
  approvedBy: { fullName: string } | null;
};
type Data = { expenses: Expense[]; branches: Branch[]; categories: string[] };
const categoryNames: Record<string, string> = {
  ELECTRICITY: "Electricity",
  WATER: "Water",
  INTERNET: "Internet",
  CLEANING_SUPPLIES: "Cleaning supplies",
  MAINTENANCE: "Maintenance",
  STAFF: "Staff-related",
  FOOD_BEVERAGES: "Food & beverages",
  POOL_MAINTENANCE: "Pool maintenance",
  EVENT: "Event expenses",
  OTHER: "Other operational",
};
const fetcher = async (url: string): Promise<Data> => {
  const response = await fetch(url);
  const result = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(result.error ?? "Expenses could not be loaded.");
  return result;
};

function money(amount: string, currency: string) {
  return new Intl.NumberFormat("en-LK", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(Number(amount));
}

export function ExpensesPanel({
  canManage,
  canApprove,
}: {
  canManage: boolean;
  canApprove: boolean;
}) {
  const { data, error, isLoading, mutate } = useSWR<Data>(
    "/api/admin/expenses",
    fetcher,
  );
  const [showForm, setShowForm] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function createExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(form.entries())),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(result.error ?? "Expense could not be recorded.");
      setMessage("Expense submitted for approval.");
      setShowForm(false);
      await mutate();
    } catch (caught) {
      setMessage(
        caught instanceof Error
          ? caught.message
          : "Expense could not be recorded.",
      );
    } finally {
      setPending(false);
    }
  }

  async function updateExpense(expense: Expense, status: string) {
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/expenses/${expense.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(result.error ?? "Expense status could not be updated.");
      setMessage(`Expense ${status.toLowerCase()}.`);
      await mutate();
    } catch (caught) {
      setMessage(
        caught instanceof Error
          ? caught.message
          : "Expense status could not be updated.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      className="admin-panel admin-list-panel"
      aria-labelledby="expenses-title"
    >
      <div className="admin-panel__heading admin-panel__heading--tools">
        <div>
          <p className="admin-eyebrow">BRANCH FINANCE</p>
          <h2 id="expenses-title">Expenses</h2>
          <p>
            Submit operational costs, attach receipt references and track
            approvals.
          </p>
        </div>
        {canManage && (
          <Button
            onClick={() => {
              setShowForm((value) => !value);
              setMessage("");
            }}
          >
            <ReceiptText data-icon="inline-start" />
            Record expense
          </Button>
        )}
      </div>
      {message && (
        <p className="admin-inline-notice" role="status">
          {message}
        </p>
      )}
      {showForm && canManage && (
        <form className="admin-operation-form" onSubmit={createExpense}>
          <div className="admin-panel__heading">
            <div>
              <p className="admin-eyebrow">NEW EXPENSE</p>
              <h3>Submit a branch expense</h3>
            </div>
          </div>
          <div className="admin-operation-form__grid">
            <label>
              Branch
              <select
                name="branchId"
                defaultValue={data?.branches[0]?.id ?? ""}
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
              Category
              <select name="category" defaultValue="OTHER" required>
                {data?.categories.map((category) => (
                  <option value={category} key={category}>
                    {categoryNames[category] ?? category}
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
                step="0.01"
                required
              />
            </label>
            <label>
              Date incurred
              <input name="incurredAt" type="date" required />
            </label>
            <label className="admin-operation-form__wide">
              Description
              <input
                name="description"
                minLength={3}
                maxLength={500}
                required
              />
            </label>
            <label className="admin-operation-form__wide">
              Receipt URL (optional)
              <input name="receiptUrl" type="url" maxLength={2048} />
            </label>
          </div>
          <div className="admin-form-actions">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowForm(false)}
            >
              Close
            </Button>
            <Button type="submit" disabled={pending || !data?.branches.length}>
              {pending ? "Saving…" : "Submit for approval"}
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
        <div className="admin-loading">Loading expenses…</div>
      ) : data?.expenses.length ? (
        <div className="admin-table-wrap">
          <table className="admin-table admin-expense-table">
            <thead>
              <tr>
                <th>DATE / ITEM</th>
                <th>BRANCH</th>
                <th>SUBMITTED BY</th>
                <th>AMOUNT</th>
                <th>STATUS</th>
                {canApprove && <th>ACTIONS</th>}
              </tr>
            </thead>
            <tbody>
              {data.expenses.map((expense) => (
                <tr key={expense.id}>
                  <td>
                    <strong>
                      {categoryNames[expense.category] ?? expense.category}
                    </strong>
                    <small>{expense.description}</small>
                    <small>
                      {new Intl.DateTimeFormat("en-LK", {
                        dateStyle: "medium",
                        timeZone: "Asia/Colombo",
                      }).format(
                        new Date(`${expense.incurredAt}T00:00:00.000Z`),
                      )}
                      {expense.receiptUrl && (
                        <>
                          {" "}
                          ·{" "}
                          <a
                            href={expense.receiptUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Receipt
                          </a>
                        </>
                      )}
                    </small>
                  </td>
                  <td>{expense.branch.name}</td>
                  <td>
                    {expense.submittedBy.fullName}
                    {expense.approvedBy && (
                      <small>Approved by {expense.approvedBy.fullName}</small>
                    )}
                  </td>
                  <td>{money(expense.amount, expense.currency)}</td>
                  <td>
                    <span
                      className={`admin-status admin-status--${expense.status.toLowerCase()}`}
                    >
                      {expense.status}
                    </span>
                  </td>
                  {canApprove && (
                    <td>
                      <div className="admin-row-actions">
                        {expense.status === "SUBMITTED" && (
                          <>
                            <Button
                              size="sm"
                              disabled={pending}
                              onClick={() => updateExpense(expense, "APPROVED")}
                            >
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={pending}
                              onClick={() => updateExpense(expense, "REJECTED")}
                            >
                              Reject
                            </Button>
                          </>
                        )}
                        {expense.status === "APPROVED" && (
                          <Button
                            size="sm"
                            disabled={pending}
                            onClick={() => updateExpense(expense, "PAID")}
                          >
                            Mark paid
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
        <div className="admin-empty-state">
          <span>
            <ReceiptText aria-hidden="true" />
          </span>
          <strong>No expenses recorded</strong>
          <p>Submitted costs and their approval history will appear here.</p>
        </div>
      )}
      <p className="admin-list-footnote">
        Receipt links are references stored with the expense record. Approval is
        blocked for the person who submitted the expense.
      </p>
    </section>
  );
}
