"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  BedDouble,
  Building2,
  CalendarCheck2,
  CalendarDays,
  ChevronRight,
  CircleHelp,
  CreditCard,
  DoorOpen,
  LogOut,
  Plus,
  UsersRound,
  Waves,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReservationsPanel } from "@/components/admin/reservations-panel";
import { PaymentsPanel } from "@/components/admin/payments-panel";
import { RoomsPanel } from "@/components/admin/rooms-panel";
import { PackagesPanel } from "@/components/admin/packages-panel";
import { EventsPanel } from "@/components/admin/events-panel";
import { OperationsPanel } from "@/components/admin/operations-panel";
import { InsightsPanel } from "@/components/admin/insights-panel";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { AdminOverview } from "@/lib/admin-data";

type Branch = {
  id: string;
  name: string;
  slug: string;
  addressLine1: string;
  city: string;
  district: string | null;
  isActive: boolean;
  _count: { rooms: number; reservations: number; staff: number };
};

type AdminConsoleProps = {
  user: { id: string; fullName: string; email: string; role: string };
  overview: AdminOverview | null;
  branches: Branch[];
  hasBranchAccess: boolean;
};

const navItems = [
  { id: "overview", label: "Overview", icon: CalendarCheck2 },
  { id: "reservations", label: "Reservations", icon: CalendarDays },
  { id: "payments", label: "Payments & refunds", icon: CreditCard },
  { id: "rooms", label: "Rooms & categories", icon: BedDouble },
  { id: "packages", label: "Pool & day-out", icon: Waves },
  { id: "events", label: "Events", icon: CalendarDays },
  { id: "operations", label: "Staff & operations", icon: UsersRound },
  { id: "insights", label: "Finance & insights", icon: CreditCard },
  { id: "branches", label: "Branches", icon: Building2 },
];

function formatCurrency(value: string, currency: string) {
  return new Intl.NumberFormat("en-LK", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(Number(value));
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    timeZone: "Asia/Colombo",
  }).format(new Date(`${value}T00:00:00.000Z`));
}

export function AdminConsole({
  user,
  overview,
  branches,
  hasBranchAccess,
}: AdminConsoleProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState("overview");
  const [showBranchForm, setShowBranchForm] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [archiveId, setArchiveId] = useState<string | null>(null);

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/admin/sign-in");
    router.refresh();
  }

  async function createBranch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setMessage("");
    setPending(true);
    try {
      const form = new FormData(formElement);
      const response = await fetch("/api/admin/branches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(form.entries())),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMessage(result.error ?? "Could not create this branch.");
        return;
      }
      setMessage("Branch created.");
      setShowBranchForm(false);
      formElement.reset();
      router.refresh();
    } catch {
      setMessage(
        "The local server could not save this branch. Check the database connection and try again.",
      );
    } finally {
      setPending(false);
    }
  }

  async function archiveBranch(branchId: string) {
    setPending(true);
    const response = await fetch(`/api/admin/branches/${branchId}`, {
      method: "DELETE",
    });
    const result = await response.json().catch(() => ({}));
    setPending(false);
    setArchiveId(null);
    setMessage(
      response.ok
        ? "Branch archived. Its history remains in the database."
        : (result.error ?? "Could not archive this branch."),
    );
    if (response.ok) router.refresh();
  }

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar" aria-label="Admin navigation">
        <a className="admin-brand" href="/" aria-label="Arden Villa home">
          <span className="admin-brand__mark">A</span>
          <span>
            <strong>ARDEN</strong>
            <small>VILLA OPERATIONS</small>
          </span>
        </a>
        <div className="admin-sidebar__label">WORKSPACE</div>
        <nav className="admin-nav">
          {navItems
            .filter(
              (item) =>
                item.id !== "operations" ||
                [
                  "SUPER_ADMIN",
                  "ADMIN",
                  "BRANCH_MANAGER",
                  "RECEPTION",
                  "HOUSEKEEPING",
                ].includes(user.role),
            )
            .filter(
              (item) =>
                item.id !== "insights" ||
                ["SUPER_ADMIN", "ADMIN", "BRANCH_MANAGER", "FINANCE"].includes(
                  user.role,
                ),
            )
            .map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                className={`admin-nav__item${activeTab === id ? " is-active" : ""}`}
                type="button"
                onClick={() => {
                  setActiveTab(id);
                  setMessage("");
                }}
                aria-current={activeTab === id ? "page" : undefined}
              >
                <Icon aria-hidden="true" />
                {label}
                {activeTab === id && (
                  <ChevronRight
                    className="admin-nav__chevron"
                    aria-hidden="true"
                  />
                )}
              </button>
            ))}
        </nav>
        <div className="admin-sidebar__bottom">
          <div className="admin-sidebar__profile">
            <span className="admin-avatar">
              {user.fullName.slice(0, 1).toUpperCase()}
            </span>
            <span>
              <strong>{user.fullName}</strong>
              <small>{user.role.replaceAll("_", " ")}</small>
            </span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="admin-signout"
            onClick={signOut}
          >
            <LogOut data-icon="inline-start" />
            Sign out
          </Button>
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <div className="admin-breadcrumb">
            <span>Arden Villa</span>
            <ChevronRight aria-hidden="true" />
            <strong>
              {navItems.find((item) => item.id === activeTab)?.label}
            </strong>
          </div>
          <div className="admin-topbar__right">
            <span className="admin-live">
              <span />
              LOCAL WORKSPACE
            </span>
            <span className="admin-user-email">{user.email}</span>
          </div>
        </header>

        <div className="admin-content">
          {activeTab === "overview" ? (
            <OverviewPanel overview={overview} />
          ) : activeTab === "branches" ? (
            <BranchesPanel
              branches={branches}
              hasBranchAccess={hasBranchAccess}
              showBranchForm={showBranchForm}
              setShowBranchForm={setShowBranchForm}
              pending={pending}
              message={message}
              setMessage={setMessage}
              createBranch={createBranch}
              archiveId={archiveId}
              setArchiveId={setArchiveId}
              archiveBranch={archiveBranch}
            />
          ) : activeTab === "reservations" ? (
            <ReservationsPanel
              canManage={[
                "SUPER_ADMIN",
                "ADMIN",
                "BRANCH_MANAGER",
                "RECEPTION",
              ].includes(user.role)}
            />
          ) : activeTab === "payments" ? (
            <PaymentsPanel
              canManage={[
                "SUPER_ADMIN",
                "ADMIN",
                "BRANCH_MANAGER",
                "RECEPTION",
                "FINANCE",
              ].includes(user.role)}
            />
          ) : activeTab === "rooms" ? (
            <RoomsPanel
              branches={branches.map(({ id, name }) => ({ id, name }))}
              canManage={[
                "SUPER_ADMIN",
                "ADMIN",
                "BRANCH_MANAGER",
                "RECEPTION",
              ].includes(user.role)}
            />
          ) : activeTab === "packages" ? (
            <PackagesPanel
              canManage={[
                "SUPER_ADMIN",
                "ADMIN",
                "BRANCH_MANAGER",
                "RECEPTION",
              ].includes(user.role)}
            />
          ) : activeTab === "events" ? (
            <EventsPanel
              canManage={[
                "SUPER_ADMIN",
                "ADMIN",
                "BRANCH_MANAGER",
                "RECEPTION",
              ].includes(user.role)}
            />
          ) : activeTab === "operations" ? (
            <OperationsPanel role={user.role} />
          ) : activeTab === "insights" ? (
            <InsightsPanel role={user.role} />
          ) : (
            <BranchesPanel
              branches={branches}
              hasBranchAccess={hasBranchAccess}
              showBranchForm={showBranchForm}
              setShowBranchForm={setShowBranchForm}
              pending={pending}
              message={message}
              setMessage={setMessage}
              createBranch={createBranch}
              archiveId={archiveId}
              setArchiveId={setArchiveId}
              archiveBranch={archiveBranch}
            />
          )}
          {!overview && (
            <p className="admin-inline-notice" role="status">
              <CircleHelp aria-hidden="true" /> Live figures appear after the
              local PostgreSQL schema has been applied.
            </p>
          )}
          {message && activeTab === "overview" && (
            <p className="admin-inline-notice" role="status">
              {message}
            </p>
          )}
        </div>
      </main>
    </div>
  );
}

function OverviewPanel({ overview }: { overview: AdminOverview | null }) {
  const metrics = [
    {
      label: "Active branches",
      value: overview ? String(overview.branches) : "—",
      note: "Across your access",
    },
    {
      label: "Occupied rooms",
      value: overview ? `${overview.occupiedRooms} / ${overview.rooms}` : "—",
      note: overview
        ? `${overview.occupancyRate}% occupancy today`
        : "Live inventory",
    },
    {
      label: "Arrivals today",
      value: overview ? String(overview.arrivalsToday) : "—",
      note: overview
        ? `${overview.departuresToday} departures`
        : "Reservations only",
    },
    {
      label: "Revenue this month",
      value: overview
        ? formatCurrency(overview.monthlyRevenue, overview.currency)
        : "—",
      note: "Paid transactions only",
    },
  ];
  return (
    <>
      <div className="admin-page-heading">
        <div>
          <p className="admin-eyebrow">PROPERTY OPERATIONS</p>
          <h1>Good day, welcome back.</h1>
          <p>Here&apos;s the live picture across your Arden Villa workspace.</p>
        </div>
        <div className="admin-date-chip">
          <CalendarCheck2 aria-hidden="true" />
          {overview ? formatDate(overview.businessDate) : "LOCAL DATABASE"}
        </div>
      </div>
      {!overview && (
        <div className="admin-db-alert">
          <span className="admin-db-alert__dot" />
          <div>
            <strong>
              Connect your local database to activate the console.
            </strong>
            <p>
              Set <code>DATABASE_URL</code>, apply the included migrations, then
              create the first administrator account.
            </p>
          </div>
          <a href="/admin/setup">
            Setup guide <ChevronRight aria-hidden="true" />
          </a>
        </div>
      )}
      <section className="admin-metrics" aria-label="Property summary">
        {metrics.map((metric, index) => (
          <article className="admin-metric" key={metric.label}>
            <div className="admin-metric__top">
              <span>{metric.label}</span>
              <span className="admin-metric__index">0{index + 1}</span>
            </div>
            <strong>{metric.value}</strong>
            <small>{metric.note}</small>
          </article>
        ))}
      </section>
      <div className="admin-overview-grid">
        <section className="admin-panel admin-reservations-panel">
          <div className="admin-panel__heading">
            <div>
              <p className="admin-eyebrow">GUEST ACTIVITY</p>
              <h2>Recent reservations</h2>
            </div>
            <span className="admin-panel__icon">
              <CalendarCheck2 aria-hidden="true" />
            </span>
          </div>
          {overview?.recentReservations.length ? (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>GUEST</th>
                    <th>STAY</th>
                    <th>BRANCH</th>
                    <th>STATUS</th>
                    <th className="admin-table__amount">TOTAL</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.recentReservations.map((reservation) => (
                    <tr key={reservation.id}>
                      <td>
                        <strong>{reservation.guestName}</strong>
                        <small>{reservation.bookingReference}</small>
                      </td>
                      <td>
                        {formatDate(reservation.checkIn)} —{" "}
                        {formatDate(reservation.checkOut)}
                      </td>
                      <td>{reservation.branchName}</td>
                      <td>
                        <span
                          className={`admin-status admin-status--${reservation.status.toLowerCase()}`}
                        >
                          {reservation.status.replaceAll("_", " ")}
                        </span>
                      </td>
                      <td className="admin-table__amount">
                        {formatCurrency(
                          reservation.totalAmount,
                          overview.currency,
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={<DoorOpen aria-hidden="true" />}
              title="No reservation activity yet"
              detail="Confirmed guest stays will appear here once they are recorded."
            />
          )}
        </section>
        <section className="admin-panel admin-operations-panel">
          <div className="admin-panel__heading">
            <div>
              <p className="admin-eyebrow">TODAY&apos;S OPERATIONS</p>
              <h2>Keep things moving</h2>
            </div>
            <span className="admin-panel__icon">
              <UsersRound aria-hidden="true" />
            </span>
          </div>
          <div className="admin-operational-row">
            <span className="admin-operational-row__icon">
              <DoorOpen aria-hidden="true" />
            </span>
            <span>
              <strong>Active stays</strong>
              <small>Guests currently checked in</small>
            </span>
            <b>{overview ? overview.activeStays : "—"}</b>
          </div>
          <div className="admin-operational-row">
            <span className="admin-operational-row__icon">
              <Building2 aria-hidden="true" />
            </span>
            <span>
              <strong>Housekeeping queue</strong>
              <small>Queued or in progress</small>
            </span>
            <b>{overview ? overview.openHousekeeping : "—"}</b>
          </div>
          <div className="admin-operational-row">
            <span className="admin-operational-row__icon">
              <CircleHelp aria-hidden="true" />
            </span>
            <span>
              <strong>Maintenance requests</strong>
              <small>Open across your branches</small>
            </span>
            <b>{overview ? overview.openMaintenance : "—"}</b>
          </div>
          <div className="admin-stock-note">
            <strong>{overview ? overview.lowStockItems : "—"}</strong>
            <span>items at or below their reorder level</span>
          </div>
        </section>
      </div>
      <div className="admin-foundation-note">
        <Building2 aria-hidden="true" />
        <p>
          Private workspace for bookings, rooms, guests, and day-to-day villa
          operations.
        </p>
        <span>ARDEN VILLA · SRI LANKA</span>
      </div>
    </>
  );
}

type BranchesPanelProps = {
  branches: Branch[];
  hasBranchAccess: boolean;
  showBranchForm: boolean;
  setShowBranchForm: (value: boolean) => void;
  pending: boolean;
  message: string;
  setMessage: (value: string) => void;
  createBranch: (event: FormEvent<HTMLFormElement>) => void;
  archiveId: string | null;
  setArchiveId: (value: string | null) => void;
  archiveBranch: (id: string) => void;
};

function BranchesPanel({
  branches,
  hasBranchAccess,
  showBranchForm,
  setShowBranchForm,
  pending,
  message,
  setMessage,
  createBranch,
  archiveId,
  setArchiveId,
  archiveBranch,
}: BranchesPanelProps) {
  return (
    <>
      <div className="admin-page-heading admin-page-heading--branches">
        <div>
          <p className="admin-eyebrow">PROPERTY SETUP</p>
          <h1>Branches</h1>
          <p>
            Manage branch identity and see its connected rooms and bookings.
          </p>
        </div>
        {hasBranchAccess && (
          <Button
            className="admin-primary-button"
            onClick={() => {
              setShowBranchForm(!showBranchForm);
              setMessage("");
            }}
          >
            <Plus data-icon="inline-start" />
            Add branch
          </Button>
        )}
      </div>
      {message && (
        <p className="admin-inline-notice" role="status">
          {message}
        </p>
      )}
      {showBranchForm && (
        <section className="admin-panel admin-branch-form-panel">
          <div className="admin-panel__heading">
            <div>
              <p className="admin-eyebrow">NEW PROPERTY</p>
              <h2>Add a branch</h2>
            </div>
          </div>
          <form onSubmit={createBranch}>
            <FieldGroup className="admin-branch-form__grid">
              <Field>
                <FieldLabel htmlFor="branch-name">Branch name</FieldLabel>
                <Input
                  id="branch-name"
                  name="name"
                  minLength={2}
                  maxLength={120}
                  required
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="branch-slug">URL slug</FieldLabel>
                <Input
                  id="branch-slug"
                  name="slug"
                  pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                  maxLength={80}
                  required
                />
                <small className="admin-field-help">
                  Lowercase letters, numbers, and hyphens.
                </small>
              </Field>
              <Field>
                <FieldLabel htmlFor="branch-address">Address</FieldLabel>
                <Input
                  id="branch-address"
                  name="addressLine1"
                  minLength={3}
                  maxLength={200}
                  required
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="branch-city">City</FieldLabel>
                <Input
                  id="branch-city"
                  name="city"
                  minLength={2}
                  maxLength={100}
                  required
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="branch-district">District</FieldLabel>
                <Input id="branch-district" name="district" maxLength={100} />
              </Field>
              <Field>
                <FieldLabel htmlFor="branch-phone">Phone</FieldLabel>
                <Input
                  id="branch-phone"
                  name="phone"
                  type="tel"
                  maxLength={40}
                  autoComplete="tel"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="branch-email">Email</FieldLabel>
                <Input
                  id="branch-email"
                  name="email"
                  type="email"
                  maxLength={254}
                  autoComplete="email"
                />
              </Field>
            </FieldGroup>
            <div className="admin-form-actions">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowBranchForm(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Saving…" : "Create branch"}
              </Button>
            </div>
          </form>
        </section>
      )}
      <section className="admin-panel admin-branch-list-panel">
        <div className="admin-panel__heading">
          <div>
            <p className="admin-eyebrow">PROPERTY DIRECTORY</p>
            <h2>
              All branches{" "}
              <span className="admin-count-badge">{branches.length}</span>
            </h2>
          </div>
        </div>
        {branches.length ? (
          <div className="admin-table-wrap">
            <table className="admin-table admin-branch-table">
              <thead>
                <tr>
                  <th>BRANCH</th>
                  <th>ROOMS</th>
                  <th>RESERVATIONS</th>
                  <th>TEAM</th>
                  <th>STATUS</th>
                  {hasBranchAccess && <th />}
                </tr>
              </thead>
              <tbody>
                {branches.map((branch) => (
                  <tr key={branch.id}>
                    <td>
                      <strong>{branch.name}</strong>
                      <small>
                        {branch.addressLine1}, {branch.city}
                        {branch.district ? ` · ${branch.district}` : ""}
                      </small>
                    </td>
                    <td>{branch._count.rooms}</td>
                    <td>{branch._count.reservations}</td>
                    <td>{branch._count.staff}</td>
                    <td>
                      <span
                        className={`admin-status ${branch.isActive ? "admin-status--confirmed" : "admin-status--cancelled"}`}
                      >
                        {branch.isActive ? "ACTIVE" : "ARCHIVED"}
                      </span>
                    </td>
                    {hasBranchAccess && (
                      <td className="admin-table__action">
                        {archiveId === branch.id ? (
                          <span className="admin-confirm-archive">
                            <button
                              type="button"
                              onClick={() => archiveBranch(branch.id)}
                              disabled={pending}
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setArchiveId(null)}
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          branch.isActive && (
                            <button
                              className="admin-link-button"
                              type="button"
                              onClick={() => setArchiveId(branch.id)}
                            >
                              Archive
                            </button>
                          )
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={<Building2 aria-hidden="true" />}
            title="No branches recorded"
            detail="Create your first branch to begin organizing rooms and reservations."
          />
        )}
      </section>
      <p className="admin-branch-footnote">
        Archiving a branch keeps its booking and payment history intact.
      </p>
    </>
  );
}

function EmptyState({
  icon,
  title,
  detail,
}: {
  icon: ReactNode;
  title: string;
  detail: string;
}) {
  return (
    <div className="admin-empty-state">
      <span>{icon}</span>
      <strong>{title}</strong>
      <p>{detail}</p>
    </div>
  );
}
