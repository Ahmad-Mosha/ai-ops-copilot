"use client";

import { useState, useSyncExternalStore } from "react";
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Clock,
  Package,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  ActiveTab,
  ChannelType,
  DailyOpsSummary,
  DailyTrendPoint,
  DelayedOrdersResult,
  LowStockItem,
  PaymentDiscrepancyItem,
} from "@/lib/types";
import {
  formatChannelName,
  formatCompactMoney,
  formatDelayReason,
  formatDiscrepancyLabel,
  formatMoney,
  formatShortDay,
  formatSignedDelta,
  formatWholeMoney,
} from "@/lib/format";
import { cn } from "@/lib/utils";

interface OverviewDashboardProps {
  summary: DailyOpsSummary | null;
  trends: DailyTrendPoint[];
  discrepancies: PaymentDiscrepancyItem[];
  delayedData: DelayedOrdersResult | null;
  lowStockItems: LowStockItem[];
  loading: boolean;
  onSelectTab: (tab: ActiveTab) => void;
  onSelectChannel: (channel: ChannelType | "") => void;
  onInspectOrder: (orderId: number) => void;
  onAskCopilot: (prompt: string) => void;
}

const emptySubscribe = () => () => {};

function MiniBars({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  return (
    <div
      aria-hidden="true"
      className="flex h-10 items-end gap-1"
    >
      {values.map((v, idx) => {
        const heightPct = Math.max(14, Math.round((v / max) * 100));
        const isLast = idx === values.length - 1;
        return (
          <span
            key={idx}
            style={{ height: `${heightPct}%` }}
            className={cn(
              "w-1.5 rounded-full transition-all",
              isLast ? "bg-ink" : "bg-ink/20"
            )}
          />
        );
      })}
    </div>
  );
}

export function OverviewDashboard({
  summary,
  trends,
  discrepancies,
  delayedData,
  lowStockItems,
  loading,
  onSelectTab,
  onSelectChannel,
  onInspectOrder,
  onAskCopilot,
}: OverviewDashboardProps) {
  const [chartMode, setChartMode] = useState<"revenue" | "orders">("revenue");
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  if (loading && !summary) {
    return (
      <div className="space-y-5 p-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="card-elevated h-36 animate-pulse rounded-2xl p-5"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="card-elevated h-88 animate-pulse rounded-2xl xl:col-span-7" />
          <div className="card-elevated h-88 animate-pulse rounded-2xl xl:col-span-5" />
        </div>
      </div>
    );
  }

  if (!summary) return null;

  const recent7 = trends.slice(-7);
  const prev7 = trends.slice(-8, -1);
  const avgPrevOrders =
    prev7.length > 0
      ? prev7.reduce((sum, p) => sum + p.order_count, 0) / prev7.length
      : summary.order_volume;
  const orderDeltaPct =
    avgPrevOrders > 0
      ? Math.round(
          ((summary.order_volume - avgPrevOrders) / avgPrevOrders) * 100
        )
      : 0;

  const captureRate =
    summary.gross_revenue > 0
      ? Math.min(
          100,
          Math.round((summary.captured_revenue / summary.gross_revenue) * 100)
        )
      : 100;

  const totalChannelRevenue = summary.channel_breakdown.reduce(
    (acc, item) => acc + item.revenue,
    0
  );

  const chartData = trends.map((pt) => ({
    ...pt,
    label: formatShortDay(pt.day),
  }));

  // SVG Ring math (radius 44 -> circumference ~ 276.46)
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset =
    circumference - (Math.min(captureRate, 100) / 100) * circumference;

  const maxDelayReason = Math.max(
    1,
    ...(delayedData?.reason_breakdown.map((b) => b.delayed_count) ?? [1])
  );

  return (
    <div className="@container space-y-5 p-4 sm:p-6">
      {/* Row 1: 4 Spacious Rounded KPI Cards (Container-query responsive) */}
      <div className="grid grid-cols-1 gap-4 @md:grid-cols-2 @5xl:grid-cols-4">
        {/* Card 1: Today's Orders */}
        <button
          type="button"
          onClick={() => onSelectTab("orders")}
          className="card-elevated group flex flex-col justify-between rounded-2xl p-5 text-left transition-all hover:border-strong"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-hairline bg-subtle text-ink">
                <ShoppingBag className="h-4 w-4" />
              </span>
              <span className="whitespace-nowrap font-mono text-2xl font-semibold tracking-tight tabular-nums text-ink">
                {summary.order_volume}
              </span>
            </div>
            <div className="shrink-0">
              <MiniBars values={recent7.map((p) => p.order_count)} />
            </div>
          </div>

          <div className="mt-4">
            <div className="text-sm font-medium text-ink">
              Today&apos;s Orders
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
              <span
                className={cn(
                  "font-medium tabular-nums",
                  orderDeltaPct >= 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-ink-secondary"
                )}
              >
                {orderDeltaPct >= 0 ? `+${orderDeltaPct}%` : `${orderDeltaPct}%`}
              </span>
              <span>vs 7-day daily average</span>
            </div>
          </div>
        </button>

        {/* Card 2: Captured Revenue */}
        <button
          type="button"
          onClick={() => onSelectTab("orders")}
          className="card-elevated group flex flex-col justify-between rounded-2xl p-5 text-left transition-all hover:border-strong"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-hairline bg-subtle text-ink">
                <Wallet className="h-4 w-4" />
              </span>
              <span className="whitespace-nowrap font-mono text-2xl font-semibold tracking-tight tabular-nums text-ink">
                {formatCompactMoney(summary.captured_revenue)}
              </span>
            </div>
            <div className="shrink-0">
              <MiniBars values={recent7.map((p) => p.captured_revenue)} />
            </div>
          </div>

          <div className="mt-4">
            <div className="text-sm font-medium text-ink">Captured Revenue</div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
              <span className="whitespace-nowrap font-mono font-medium tabular-nums text-ink-secondary">
                {formatWholeMoney(summary.gross_revenue)}
              </span>
              <span>gross GMV today</span>
            </div>
          </div>
        </button>

        {/* Card 3: Payment Discrepancies */}
        <button
          type="button"
          onClick={() => onSelectTab("discrepancies")}
          className="card-elevated group flex flex-col justify-between rounded-2xl p-5 text-left transition-all hover:border-strong"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-red-500/20 bg-red-500/10 text-red-600 dark:text-red-400">
                <AlertCircle className="h-4 w-4" />
              </span>
              <span className="whitespace-nowrap font-mono text-2xl font-semibold tracking-tight tabular-nums text-ink">
                {summary.discrepancy_count}
              </span>
            </div>
            <span className="shrink-0 whitespace-nowrap rounded-full bg-red-500/10 px-2.5 py-1 text-xs font-medium text-red-600 dark:text-red-400">
              {summary.today_discrepancy_count} today
            </span>
          </div>

          <div className="mt-4">
            <div className="text-sm font-medium text-ink">
              Payment Discrepancies
            </div>
            <div className="mt-1 flex items-center justify-between text-xs text-ink-muted">
              <span>Duplicate, underpaid & unpaid</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" />
            </div>
          </div>
        </button>

        {/* Card 4: SLA Delayed Orders */}
        <button
          type="button"
          onClick={() => onSelectTab("delays")}
          className="card-elevated group flex flex-col justify-between rounded-2xl p-5 text-left transition-all hover:border-strong"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400">
                <Clock className="h-4 w-4" />
              </span>
              <span className="whitespace-nowrap font-mono text-2xl font-semibold tracking-tight tabular-nums text-ink">
                {summary.delayed_orders_count}
              </span>
            </div>
            <span className="shrink-0 whitespace-nowrap rounded-full bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-600 dark:text-amber-400">
              {summary.out_of_stock_count} stockouts
            </span>
          </div>

          <div className="mt-4">
            <div className="text-sm font-medium text-ink">
              Missed SLA Deliveries
            </div>
            <div className="mt-1 flex items-center justify-between text-xs text-ink-muted">
              <span>{summary.low_stock_count} SKUs below reorder level</span>
              <ArrowRight className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-100" />
            </div>
          </div>
        </button>
      </div>

      {/* Row 2: 14-Day Performance Chart + Channel & Settlement Health Bento */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left Wide Card: 14-Day Revenue & Orders Chart */}
        <section className="card-elevated flex flex-col justify-between rounded-2xl p-6 xl:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-ink">
                Revenue & Order Performance
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                14-day multi-channel settlement trend from PostgreSQL
              </p>
            </div>

            <div className="inline-flex rounded-xl border border-hairline bg-subtle p-1">
              <button
                type="button"
                onClick={() => setChartMode("revenue")}
                className={cn(
                  "rounded-lg px-3 py-1 text-xs font-medium transition-colors",
                  chartMode === "revenue"
                    ? "bg-surface text-ink shadow-2xs"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                Revenue
              </button>
              <button
                type="button"
                onClick={() => setChartMode("orders")}
                className={cn(
                  "rounded-lg px-3 py-1 text-xs font-medium transition-colors",
                  chartMode === "orders"
                    ? "bg-surface text-ink shadow-2xs"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                Orders
              </button>
            </div>
          </div>

          <div className="mt-6 h-64 w-full">
            {isClient && chartData.length > 0 && (
              <ResponsiveContainer width="100%" height="100%">
                {chartMode === "revenue" ? (
                  <AreaChart
                    data={chartData}
                    margin={{ top: 6, right: 6, left: -12, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient
                        id="monoRevenueFill"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="0%"
                          stopColor="var(--chart-primary)"
                          stopOpacity={0.22}
                        />
                        <stop
                          offset="100%"
                          stopColor="var(--chart-primary)"
                          stopOpacity={0.0}
                        />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      stroke="var(--chart-grid)"
                      strokeDasharray="3 3"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 11, fill: "var(--fg-muted)" }}
                      dy={6}
                    />
                    <YAxis
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 11, fill: "var(--fg-muted)" }}
                      tickFormatter={(v: number) =>
                        v >= 1000 ? `${Math.round(v / 1000)}k` : String(v)
                      }
                    />
                    <Tooltip
                      cursor={{
                        stroke: "var(--border-strong)",
                        strokeDasharray: "3 3",
                      }}
                      content={({ active, payload, label }) => {
                        if (!active || !payload || !payload.length) return null;
                        const pt = payload[0].payload as DailyTrendPoint;
                        return (
                          <div className="rounded-xl border border-hairline bg-elevated p-3 text-xs shadow-lg">
                            <div className="font-medium text-ink">{label}</div>
                            <div className="mt-1.5 space-y-1">
                              <div className="flex items-center justify-between gap-5">
                                <span className="text-ink-muted">
                                  Gross GMV
                                </span>
                                <span className="font-mono font-medium tabular-nums text-ink">
                                  {formatMoney(pt.revenue)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-5">
                                <span className="text-ink-muted">Captured</span>
                                <span className="font-mono tabular-nums text-ink-secondary">
                                  {formatMoney(pt.captured_revenue)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-5 border-t border-hairline pt-1">
                                <span className="text-ink-muted">Orders</span>
                                <span className="font-mono tabular-nums text-ink">
                                  {pt.order_count}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="revenue"
                      stroke="var(--chart-primary)"
                      strokeWidth={2}
                      fill="url(#monoRevenueFill)"
                    />
                    <Area
                      type="monotone"
                      dataKey="captured_revenue"
                      stroke="var(--chart-secondary)"
                      strokeWidth={1.5}
                      strokeDasharray="4 4"
                      fill="none"
                    />
                  </AreaChart>
                ) : (
                  <BarChart
                    data={chartData}
                    margin={{ top: 6, right: 6, left: -20, bottom: 0 }}
                  >
                    <CartesianGrid
                      stroke="var(--chart-grid)"
                      strokeDasharray="3 3"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 11, fill: "var(--fg-muted)" }}
                      dy={6}
                    />
                    <YAxis
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 11, fill: "var(--fg-muted)" }}
                    />
                    <Tooltip
                      cursor={{ fill: "var(--bg-hover)", opacity: 0.5 }}
                      content={({ active, payload, label }) => {
                        if (!active || !payload || !payload.length) return null;
                        const pt = payload[0].payload as DailyTrendPoint;
                        return (
                          <div className="rounded-xl border border-hairline bg-elevated p-3 text-xs shadow-lg">
                            <div className="font-medium text-ink">{label}</div>
                            <div className="mt-1.5 space-y-1">
                              <div className="flex items-center justify-between gap-5">
                                <span className="text-ink-muted">Orders</span>
                                <span className="font-mono font-medium tabular-nums text-ink">
                                  {pt.order_count}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-5">
                                <span className="text-ink-muted">
                                  Discrepancies
                                </span>
                                <span className="font-mono tabular-nums text-red-500">
                                  {pt.discrepancy_count}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Bar
                      dataKey="order_count"
                      fill="var(--chart-primary)"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={28}
                    />
                  </BarChart>
                )}
              </ResponsiveContainer>
            )}
          </div>
        </section>

        {/* Right Bento Card: Settlement Ring + Channel Breakdown */}
        <section className="card-elevated flex flex-col justify-between rounded-2xl p-6 xl:col-span-5">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-ink">
                Channel & Settlement Mix
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Today&apos;s revenue share and payment capture rate
              </p>
            </div>
            <TrendingUp className="h-4 w-4 text-ink-muted" />
          </div>

          {/* Ring Gauge + Two Mini Metric Tiles */}
          <div className="my-5 grid grid-cols-1 items-center gap-4 sm:grid-cols-12">
            <div className="flex flex-col items-center justify-center sm:col-span-5">
              <div className="relative flex h-28 w-28 items-center justify-center">
                <svg className="h-28 w-28 -rotate-90" viewBox="0 0 108 108">
                  <circle
                    cx="54"
                    cy="54"
                    r={radius}
                    fill="none"
                    stroke="var(--bg-subtle)"
                    strokeWidth="10"
                  />
                  <circle
                    cx="54"
                    cy="54"
                    r={radius}
                    fill="none"
                    stroke="var(--chart-primary)"
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeOffset}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="font-mono text-lg font-semibold tabular-nums text-ink">
                    {captureRate}%
                  </span>
                  <span className="text-[10px] text-ink-muted">Captured</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:col-span-7 sm:grid-cols-1">
              <button
                type="button"
                onClick={() => onSelectTab("reviews")}
                className="flex items-center justify-between rounded-xl border border-hairline bg-subtle/50 p-3 text-left transition-colors hover:bg-hover"
              >
                <div>
                  <div className="text-xs text-ink-muted">Pending Reviews</div>
                  <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-ink">
                    {summary.pending_reviews_count}
                  </div>
                </div>
                <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                  Queue
                </span>
              </button>

              <button
                type="button"
                onClick={() => onSelectTab("inventory")}
                className="flex items-center justify-between rounded-xl border border-hairline bg-subtle/50 p-3 text-left transition-colors hover:bg-hover"
              >
                <div>
                  <div className="text-xs text-ink-muted">Low-Stock SKUs</div>
                  <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-ink">
                    {summary.low_stock_count}
                  </div>
                </div>
                <span className="rounded-full bg-red-500/10 px-2 py-0.5 text-[11px] font-medium text-red-600 dark:text-red-400">
                  {summary.out_of_stock_count} zero
                </span>
              </button>
            </div>
          </div>

          {/* 3 Channel Progress Rows */}
          <div className="space-y-3 border-t border-hairline pt-4">
            {summary.channel_breakdown.map((ch) => {
              const pct =
                totalChannelRevenue > 0
                  ? Math.round((ch.revenue / totalChannelRevenue) * 100)
                  : 0;
              return (
                <button
                  key={ch.channel}
                  type="button"
                  onClick={() => {
                    onSelectChannel(ch.channel);
                    onSelectTab("orders");
                  }}
                  className="group block w-full text-left"
                >
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-ink group-hover:underline">
                        {formatChannelName(ch.channel)}
                      </span>
                      <span className="text-ink-muted">
                        · {ch.order_count} orders
                      </span>
                    </div>
                    <span className="font-mono font-medium tabular-nums text-ink">
                      {formatWholeMoney(ch.revenue)}{" "}
                      <span className="text-ink-muted">({pct}%)</span>
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-subtle">
                    <div
                      style={{ width: `${Math.max(pct, 4)}%` }}
                      className="h-full rounded-full bg-ink transition-all duration-300"
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Row 3: Delay Root Causes + Top Payment Discrepancies Snapshot */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left: SLA Delay Causes & Critical Stockouts */}
        <section className="card-elevated flex flex-col justify-between rounded-2xl p-6 xl:col-span-5">
          <div>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold tracking-tight text-ink">
                  SLA Delay Root Causes
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Active fulfillment bottlenecks across channels
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectTab("delays")}
                className="shrink-0 whitespace-nowrap text-xs font-medium text-ink-secondary hover:text-ink"
              >
                View all →
              </button>
            </div>

            <div className="mt-5 space-y-3.5">
              {(delayedData?.reason_breakdown ?? []).map((bucket) => {
                const widthPct = Math.round(
                  (bucket.delayed_count / maxDelayReason) * 100
                );
                return (
                  <div
                    key={bucket.delay_reason}
                    className="rounded-xl border border-hairline bg-subtle/40 p-3.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-ink">
                        {formatDelayReason(bucket.delay_reason)}
                      </span>
                      <span className="font-mono tabular-nums text-ink-secondary">
                        {bucket.delayed_count} orders · avg{" "}
                        {bucket.avg_hours_overdue}h
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-subtle">
                      <div
                        style={{ width: `${widthPct}%` }}
                        className="h-full rounded-full bg-ink"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {lowStockItems.length > 0 && (
            <div className="mt-5 border-t border-hairline pt-4">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-medium text-ink">
                  <Package className="h-3.5 w-3.5 text-ink-muted" />
                  Critical Stock Alerts
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onAskCopilot(
                      "Which out-of-stock SKUs are currently blocking delayed orders, and which channel is most affected?"
                    )
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary hover:text-ink"
                >
                  <Sparkles className="h-3 w-3" />
                  <span>Trace in Copilot</span>
                </button>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {lowStockItems.slice(0, 4).map((sku) => (
                  <button
                    key={sku.id}
                    type="button"
                    onClick={() => onSelectTab("inventory")}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-colors",
                      sku.is_out_of_stock
                        ? "border-red-500/20 bg-red-500/10 text-red-600 dark:text-red-400"
                        : "border-hairline bg-subtle text-ink-secondary hover:text-ink"
                    )}
                  >
                    <span className="font-mono font-medium">{sku.sku}</span>
                    <span className="font-mono tabular-nums opacity-80">
                      ({sku.quantity}/{sku.reorder_level})
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Right: Priority Payment Discrepancies */}
        <section className="card-elevated flex flex-col justify-between rounded-2xl p-6 xl:col-span-7">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-ink">
                Priority Payment Discrepancies
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Highest-variance orders comparing order total vs captured payments
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectTab("discrepancies")}
              className="shrink-0 whitespace-nowrap text-xs font-medium text-ink-secondary hover:text-ink"
            >
              View all {discrepancies.length} →
            </button>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-hairline text-xs text-ink-muted">
                  <th className="pb-2.5 font-medium">Order</th>
                  <th className="pb-2.5 font-medium">Customer</th>
                  <th className="pb-2.5 font-medium">Channel</th>
                  <th className="pb-2.5 font-medium text-right">Variance</th>
                  <th className="pb-2.5 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline text-[13px]">
                {discrepancies.slice(0, 5).map((item) => (
                  <tr
                    key={item.order_id}
                    className="transition-colors hover:bg-hover/40"
                  >
                    <td className="py-3 pr-3">
                      <button
                        type="button"
                        onClick={() => onInspectOrder(item.order_id)}
                        className="inline-flex items-center gap-1 rounded-md border border-hairline bg-subtle px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-ink transition-colors hover:border-strong hover:bg-hover"
                      >
                        <span>#{item.order_id}</span>
                        <ArrowUpRight className="h-3 w-3 text-ink-muted" />
                      </button>
                    </td>
                    <td className="py-3 pr-3">
                      <div className="font-medium text-ink">
                        {item.customer_name}
                      </div>
                      <div className="text-xs text-ink-muted">
                        {item.customer_city}
                      </div>
                    </td>
                    <td className="py-3 pr-3 text-xs text-ink-secondary">
                      {formatChannelName(item.channel)}
                    </td>
                    <td
                      className={cn(
                        "py-3 pr-3 text-right font-mono text-xs font-medium tabular-nums",
                        item.delta_amount > 0
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-red-600 dark:text-red-400"
                      )}
                    >
                      {formatSignedDelta(item.delta_amount)}
                    </td>
                    <td className="py-3 text-right">
                      <span
                        className={cn(
                          "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium",
                          item.discrepancy_type === "OVERCHARGED_DUPLICATE"
                            ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                            : "bg-red-500/10 text-red-600 dark:text-red-400"
                        )}
                      >
                        {formatDiscrepancyLabel(item.discrepancy_type)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
