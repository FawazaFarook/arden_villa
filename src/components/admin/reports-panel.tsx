"use client";

import useSWR from "swr";
import { Bar, BarChart, CartesianGrid, XAxis } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { CircleHelp, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

type ReportData = {
  period: { start: string; end: string };
  summary: {
    branches: number;
    rooms: number;
    occupiedRooms: number;
    guests: number;
    reservations: number;
    pendingReservations: number;
    packageReservations: number;
    revenue: string | null;
    expenses: string | null;
    net: string | null;
    currency: string | null;
  };
  monthly: Array<{ month: string; revenue: string; expenses: string }>;
  branches: Array<{
    id: string;
    name: string;
    currency: string;
    rooms: number;
    occupiedRooms: number;
    occupancyRate: number;
    revenue: string;
    expenses: string;
  }>;
};
const fetcher = async (url: string): Promise<ReportData> => {
  const response = await fetch(url);
  const result = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(result.error ?? "Reports could not be generated.");
  return result;
};
const chartConfig = {
  revenue: { label: "Revenue", color: "var(--chart-1)" },
  expenses: { label: "Expenses", color: "var(--chart-2)" },
} satisfies ChartConfig;
function money(value: string, currency: string) {
  return new Intl.NumberFormat("en-LK", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(Number(value));
}
function summaryMoney(value: string | null, currency: string | null) {
  return value !== null && currency
    ? money(value, currency)
    : "See branch totals";
}

export function ReportsPanel() {
  const { data, error, isLoading, mutate } = useSWR<ReportData>(
    "/api/admin/reports",
    fetcher,
  );
  if (error)
    return (
      <section className="admin-panel admin-list-panel">
        <div className="admin-load-error" role="alert">
          <CircleHelp aria-hidden="true" />
          <span>{error.message}</span>
          <Button variant="outline" size="sm" onClick={() => mutate()}>
            <RefreshCw data-icon="inline-start" />
            Retry
          </Button>
        </div>
      </section>
    );
  if (isLoading || !data)
    return (
      <section className="admin-panel admin-list-panel">
        <div className="admin-loading">Generating live reports…</div>
      </section>
    );
  const metrics = [
    { label: "Guests", value: String(data.summary.guests) },
    { label: "Reservations", value: String(data.summary.reservations) },
    {
      label: "Pending requests",
      value: String(data.summary.pendingReservations),
    },
    {
      label: "Package bookings",
      value: String(data.summary.packageReservations),
    },
    {
      label: "Net revenue",
      value: summaryMoney(data.summary.net, data.summary.currency),
    },
    {
      label: "Approved expenses",
      value: summaryMoney(data.summary.expenses, data.summary.currency),
    },
  ];
  const chartData = data.monthly.map((month) => ({
    month: new Intl.DateTimeFormat("en", {
      month: "short",
      timeZone: "UTC",
    }).format(new Date(`${month.month}-01T00:00:00.000Z`)),
    revenue: Number(month.revenue),
    expenses: Number(month.expenses),
  }));
  return (
    <div className="admin-reports-workspace">
      <div className="admin-page-heading">
        <div>
          <p className="admin-eyebrow">LIVE PERFORMANCE</p>
          <h1>Reports & branch health.</h1>
          <p>
            Financial activity from {data.period.start} through{" "}
            {data.period.end}; guest and booking counts are lifetime totals.
          </p>
        </div>
      </div>
      <section
        className="admin-report-metrics"
        aria-label="Operational report summary"
      >
        {metrics.map((metric) => (
          <article className="admin-report-metric" key={metric.label}>
            <span>{metric.label}</span>
            <strong>{metric.value}</strong>
          </article>
        ))}
      </section>
      <Card className="admin-report-chart">
        <CardHeader>
          <CardTitle>Revenue and expenses</CardTitle>
          <CardDescription>
            {data.summary.currency
              ? `Six-month totals in ${data.summary.currency}.`
              : "The properties use different currencies, so totals are shown per branch below."}
          </CardDescription>
        </CardHeader>
        {data.summary.currency ? (
          <CardContent>
            <ChartContainer config={chartConfig} className="h-[260px] w-full">
              <BarChart accessibilityLayer data={chartData}>
                <CartesianGrid vertical={false} />
                <XAxis
                  dataKey="month"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Bar dataKey="revenue" fill="var(--color-revenue)" radius={4} />
                <Bar
                  dataKey="expenses"
                  fill="var(--color-expenses)"
                  radius={4}
                />
              </BarChart>
            </ChartContainer>
          </CardContent>
        ) : (
          <CardContent>
            <p className="admin-list-footnote">
              Compare each branch in its own currency in the performance table.
            </p>
          </CardContent>
        )}
      </Card>
      <section className="admin-panel admin-list-panel admin-report-branches">
        <div className="admin-panel__heading">
          <div>
            <p className="admin-eyebrow">PROPERTY COMPARISON</p>
            <h2>Branch performance</h2>
          </div>
        </div>
        {data.branches.length ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>BRANCH</th>
                  <th>ROOM OCCUPANCY</th>
                  <th>REVENUE</th>
                  <th>EXPENSES</th>
                  <th>NET</th>
                </tr>
              </thead>
              <tbody>
                {data.branches.map((branch) => (
                  <tr key={branch.id}>
                    <td>
                      <strong>{branch.name}</strong>
                      <small>{branch.rooms} active rooms</small>
                    </td>
                    <td>
                      {branch.occupiedRooms}/{branch.rooms} ·{" "}
                      {branch.occupancyRate}%
                    </td>
                    <td>{money(branch.revenue, branch.currency)}</td>
                    <td>{money(branch.expenses, branch.currency)}</td>
                    <td>
                      {money(
                        (
                          Number(branch.revenue) - Number(branch.expenses)
                        ).toFixed(2),
                        branch.currency,
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="admin-empty-state">
            <strong>No branches available</strong>
          </div>
        )}
      </section>
    </div>
  );
}
