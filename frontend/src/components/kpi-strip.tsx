"use client";

import type { ActiveTab, ChannelType, DailyOpsSummary } from "@/lib/types";
import {
  channelMonogram,
  formatCompactMoney,
  formatMoney,
} from "@/lib/format";

interface KpiStripProps {
  summary: DailyOpsSummary | null;
  loading: boolean;
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  selectedChannel: ChannelType | "";
  onSelectChannel: (channel: ChannelType | "") => void;
}

export function KpiStrip({
  summary,
  loading,
  activeTab,
  onSelectTab,
  selectedChannel,
  onSelectChannel,
}: KpiStripProps) {
  if (loading && !summary) {
    return (
      <section
        aria-label="Operational metrics loading"
        className="border-b border-hairline bg-surface"
      >
        <div className="grid grid-cols-2 divide-x divide-y divide-hairline lg:grid-cols-5 lg:divide-y-0">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="p-4">
              <div className="h-3 w-24 animate-pulse bg-subtle" />
              <div className="mt-3 h-7 w-20 animate-pulse bg-subtle" />
              <div className="mt-2 h-3 w-32 animate-pulse bg-subtle" />
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (!summary) return null;

  const totalChannelRevenue = summary.channel_breakdown.reduce(
    (acc, item) => acc + item.revenue,
    0
  );

  return (
    <section
      aria-label="Daily operations telemetry"
      className="border-b border-hairline bg-surface"
    >
      {/* 5-Cell Monochrome Hairline KPI Matrix */}
      <div className="grid grid-cols-2 divide-x divide-y divide-hairline lg:grid-cols-5 lg:divide-y-0">
        {/* 1. Today's Order Volume */}
        <button
          type="button"
          onClick={() => onSelectTab("orders")}
          className={`group flex flex-col items-start p-4 text-left transition-colors hover:bg-hover ${
            activeTab === "orders" ? "bg-subtle/70" : ""
          }`}
        >
          <span className="text-[11px] font-mono uppercase tracking-wider text-ink-muted">
            Today Volume · {summary.target_date.slice(5)}
          </span>
          <span className="mt-1.5 text-2xl font-semibold tracking-tight text-ink font-mono tabular-nums">
            {summary.order_volume}
          </span>
          <span className="mt-1 text-xs text-ink-secondary font-mono tabular-nums">
            {summary.cancelled_orders} cancelled today
          </span>
        </button>

        {/* 2. Gross & Captured Revenue */}
        <button
          type="button"
          onClick={() => onSelectTab("orders")}
          className="group flex flex-col items-start p-4 text-left transition-colors hover:bg-hover"
        >
          <span className="text-[11px] font-mono uppercase tracking-wider text-ink-muted">
            Today Gross GMV
          </span>
          <span className="mt-1.5 text-2xl font-semibold tracking-tight text-ink font-mono tabular-nums">
            {formatCompactMoney(summary.gross_revenue)}
          </span>
          <span className="mt-1 text-xs text-ink-secondary font-mono tabular-nums">
            Captured: {formatMoney(summary.captured_revenue)}
          </span>
        </button>

        {/* 3. Payment Discrepancies */}
        <button
          type="button"
          onClick={() => onSelectTab("discrepancies")}
          className={`group flex flex-col items-start p-4 text-left transition-colors hover:bg-hover ${
            activeTab === "discrepancies" ? "bg-subtle/70" : ""
          }`}
        >
          <span className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-ink-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-critical" />
            Payment Discrepancies
          </span>
          <span className="mt-1.5 text-2xl font-semibold tracking-tight text-ink font-mono tabular-nums">
            {summary.discrepancy_count}
          </span>
          <span className="mt-1 text-xs text-ink-secondary font-mono tabular-nums">
            {summary.today_discrepancy_count} flagged today
          </span>
        </button>

        {/* 4. SLA Breaches */}
        <button
          type="button"
          onClick={() => onSelectTab("delays")}
          className={`group flex flex-col items-start p-4 text-left transition-colors hover:bg-hover ${
            activeTab === "delays" ? "bg-subtle/70" : ""
          }`}
        >
          <span className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-ink-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-warning" />
            SLA Delayed Orders
          </span>
          <span className="mt-1.5 text-2xl font-semibold tracking-tight text-ink font-mono tabular-nums">
            {summary.delayed_orders_count}
          </span>
          <span className="mt-1 text-xs text-ink-secondary font-mono tabular-nums">
            Past SLA deadline
          </span>
        </button>

        {/* 5. Low Stock & Pending Human Reviews */}
        <div className="col-span-2 grid grid-cols-2 divide-x divide-hairline lg:col-span-1">
          <button
            type="button"
            onClick={() => onSelectTab("inventory")}
            className={`flex flex-col items-start p-4 text-left transition-colors hover:bg-hover ${
              activeTab === "inventory" ? "bg-subtle/70" : ""
            }`}
          >
            <span className="text-[11px] font-mono uppercase tracking-wider text-ink-muted">
              Low Stock
            </span>
            <span className="mt-1.5 text-2xl font-semibold tracking-tight text-ink font-mono tabular-nums">
              {summary.low_stock_count}
            </span>
            <span className="mt-1 text-[11px] text-critical font-mono tabular-nums">
              {summary.out_of_stock_count} at 0 stock
            </span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab("reviews")}
            className={`flex flex-col items-start p-4 text-left transition-colors hover:bg-hover ${
              activeTab === "reviews" ? "bg-subtle/70" : ""
            }`}
          >
            <span className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-ink-muted">
              {summary.pending_reviews_count > 0 && (
                <span className="h-1.5 w-1.5 rounded-full bg-warning" />
              )}
              Queue
            </span>
            <span className="mt-1.5 text-2xl font-semibold tracking-tight text-ink font-mono tabular-nums">
              {summary.pending_reviews_count}
            </span>
            <span className="mt-1 text-[11px] text-ink-secondary font-mono">
              Awaiting sign-off
            </span>
          </button>
        </div>
      </div>

      {/* Monochrome Multi-Channel Distribution Bar (`noon` · `amazon` · `website`) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline bg-subtle/40 px-4 py-2 sm:px-6">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[11px] font-mono uppercase tracking-wider text-ink-muted">
            Channels Today:
          </span>
          <button
            type="button"
            onClick={() => onSelectChannel("")}
            className={`border px-2 py-0.5 text-[11px] font-mono transition-colors ${
              selectedChannel === ""
                ? "border-ink bg-invert text-invert-fg"
                : "border-hairline bg-surface text-ink-secondary hover:border-strong hover:text-ink"
            }`}
          >
            ALL
          </button>
          {summary.channel_breakdown.map((ch) => {
            const pct =
              totalChannelRevenue > 0
                ? Math.round((ch.revenue / totalChannelRevenue) * 100)
                : 0;
            const isSelected = selectedChannel === ch.channel;
            return (
              <button
                key={ch.channel}
                type="button"
                onClick={() =>
                  onSelectChannel(isSelected ? "" : ch.channel)
                }
                className={`flex items-center gap-1.5 border px-2 py-0.5 text-[11px] font-mono tabular-nums transition-colors ${
                  isSelected
                    ? "border-ink bg-invert text-invert-fg"
                    : "border-hairline bg-surface text-ink-secondary hover:border-strong hover:text-ink"
                }`}
              >
                <span className="font-semibold">
                  [{channelMonogram(ch.channel)}]
                </span>
                <span>{ch.channel}</span>
                <span className="opacity-70">
                  {ch.order_count} ({pct}%)
                </span>
              </button>
            );
          })}
        </div>

        {/* Visual Segmented Monochrome Proportion Bar */}
        <div
          aria-hidden="true"
          className="hidden h-1.5 w-44 overflow-hidden border border-hairline bg-surface sm:flex"
        >
          {summary.channel_breakdown.map((ch, idx) => {
            const widthPct =
              totalChannelRevenue > 0
                ? (ch.revenue / totalChannelRevenue) * 100
                : 33.3;
            const shade =
              idx === 0
                ? "bg-ink"
                : idx === 1
                  ? "bg-ink-muted"
                  : "bg-strong";
            return (
              <div
                key={ch.channel}
                style={{ width: `${widthPct}%` }}
                className={`${shade} h-full transition-all duration-300`}
              />
            );
          })}
        </div>
      </div>
    </section>
  );
}
