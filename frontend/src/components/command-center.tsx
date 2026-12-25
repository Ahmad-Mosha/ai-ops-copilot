"use client";

import { useState } from "react";
import {
  ArrowUpRight,
  Check,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import type {
  ActiveTab,
  ChannelType,
  DelayedOrdersResult,
  LowStockItem,
  ManualReviewRead,
  OrderStatusType,
  OrderSummaryItem,
  PaymentDiscrepancyItem,
  ReviewStatusType,
} from "@/lib/types";
import {
  channelMonogram,
  formatDelayReason,
  formatDiscrepancyLabel,
  formatMoney,
  formatRelativeAge,
  formatSignedDelta,
  formatTimestamp,
} from "@/lib/format";

interface CommandCenterProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  selectedChannel: ChannelType | "";
  onSelectChannel: (ch: ChannelType | "") => void;

  discrepancies: PaymentDiscrepancyItem[];
  delayedData: DelayedOrdersResult | null;
  orders: OrderSummaryItem[];
  inventory: LowStockItem[];
  reviews: ManualReviewRead[];

  orderStatusFilter: OrderStatusType | "";
  onOrderStatusFilterChange: (s: OrderStatusType | "") => void;
  orderSearch: string;
  onOrderSearchChange: (q: string) => void;

  lowStockOnly: boolean;
  onLowStockOnlyChange: (v: boolean) => void;
  categoryFilter: string;
  onCategoryFilterChange: (c: string) => void;

  reviewStatusFilter: ReviewStatusType | "";
  onReviewStatusFilterChange: (s: ReviewStatusType | "") => void;

  onInspectOrder: (orderId: number) => void;
  onAskCopilot: (prompt: string) => void;
  onResolveReview: (reviewId: number, action: "approve" | "reject") => Promise<void>;
  resolvingReviewId: number | null;
  loading: boolean;
}

const INVENTORY_CATEGORIES = [
  "",
  "Electronics",
  "Home & Kitchen",
  "Beauty & Personal Care",
  "Accessories",
];

export function CommandCenter({
  activeTab,
  onSelectTab,
  selectedChannel,
  onSelectChannel,
  discrepancies,
  delayedData,
  orders,
  inventory,
  reviews,
  orderStatusFilter,
  onOrderStatusFilterChange,
  orderSearch,
  onOrderSearchChange,
  lowStockOnly,
  onLowStockOnlyChange,
  categoryFilter,
  onCategoryFilterChange,
  reviewStatusFilter,
  onReviewStatusFilterChange,
  onInspectOrder,
  onAskCopilot,
  onResolveReview,
  resolvingReviewId,
  loading,
}: CommandCenterProps) {
  const [selectedDelayReason, setSelectedDelayReason] = useState<string>("");

  const proposedReviewsCount = reviews.filter(
    (r) => r.status === "proposed"
  ).length;

  const tabs: Array<{
    id: ActiveTab;
    label: string;
    count?: number;
    dot?: "critical" | "warning";
  }> = [
    {
      id: "discrepancies",
      label: "Discrepancies",
      count: discrepancies.length,
      dot: discrepancies.length > 0 ? "critical" : undefined,
    },
    {
      id: "delays",
      label: "SLA Delays",
      count: delayedData?.total_delayed ?? 0,
      dot: (delayedData?.total_delayed ?? 0) > 0 ? "warning" : undefined,
    },
    {
      id: "orders",
      label: "Orders",
      count: orders.length,
    },
    {
      id: "inventory",
      label: "Inventory",
      count: inventory.length,
    },
    {
      id: "reviews",
      label: "Review Queue",
      count: reviews.length,
      dot: proposedReviewsCount > 0 ? "warning" : undefined,
    },
  ];

  const filteredDelayedOrders =
    delayedData?.orders.filter(
      (o) => !selectedDelayReason || o.delay_reason === selectedDelayReason
    ) ?? [];

  const maxReasonCount = Math.max(
    1,
    ...(delayedData?.reason_breakdown.map((b) => b.delayed_count) ?? [1])
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-canvas">
      {/* Single-Row Accessible Tablist */}
      <div className="flex items-center justify-between border-b border-hairline bg-surface px-4 sm:px-6">
        <div
          role="tablist"
          aria-label="Operations Command Center views"
          className="flex overflow-x-auto"
        >
          {tabs.map((tab) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`tab-${tab.id}`}
                aria-selected={isSelected}
                onClick={() => onSelectTab(tab.id)}
                className={`flex shrink-0 items-center gap-2 px-3.5 py-3 text-xs font-medium transition-colors ${
                  isSelected
                    ? "text-ink"
                    : "text-ink-muted hover:text-ink-secondary"
                }`}
              >
                {tab.dot === "critical" && (
                  <span className="h-1.5 w-1.5 rounded-full bg-critical" />
                )}
                {tab.dot === "warning" && (
                  <span className="h-1.5 w-1.5 rounded-full bg-warning" />
                )}
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span className="border border-hairline bg-subtle px-1.5 py-0.2 text-[10px] font-mono tabular-nums text-ink-secondary">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Contextual Filter & Search Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-hairline bg-surface/60 px-4 py-2.5 sm:px-6">
        {(activeTab === "discrepancies" ||
          activeTab === "delays" ||
          activeTab === "orders") && (
          <div className="flex flex-wrap items-center gap-1.5">
            {(["", "noon", "amazon", "website"] as const).map((ch) => (
              <button
                key={ch || "all"}
                type="button"
                onClick={() => onSelectChannel(ch)}
                className={`border px-2.5 py-1 text-[11px] font-mono transition-colors ${
                  selectedChannel === ch
                    ? "border-ink bg-invert text-invert-fg"
                    : "border-hairline bg-surface text-ink-secondary hover:border-strong hover:text-ink"
                }`}
              >
                {ch === "" ? "All Channels" : ch}
              </button>
            ))}

            {activeTab === "delays" && selectedDelayReason && (
              <button
                type="button"
                onClick={() => setSelectedDelayReason("")}
                className="flex items-center gap-1 border border-ink bg-subtle px-2 py-1 text-[11px] font-mono text-ink"
              >
                <span>reason: {selectedDelayReason}</span>
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        )}

        {activeTab === "orders" && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter orders by status"
              value={orderStatusFilter}
              onChange={(e) =>
                onOrderStatusFilterChange(e.target.value as OrderStatusType | "")
              }
              className="h-7 border border-hairline bg-surface px-2 text-xs font-mono text-ink focus:border-focus focus:outline-none"
            >
              <option value="">All Statuses</option>
              <option value="pending">pending</option>
              <option value="processing">processing</option>
              <option value="shipped">shipped</option>
              <option value="delivered">delivered</option>
              <option value="cancelled">cancelled</option>
            </select>

            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-ink-muted" />
              <input
                type="search"
                value={orderSearch}
                onChange={(e) => onOrderSearchChange(e.target.value)}
                placeholder="Search #1042, customer, city..."
                aria-label="Search orders by ID, customer, or city"
                className="h-7 w-52 border border-hairline bg-surface pl-8 pr-2.5 text-xs font-mono text-ink placeholder:text-ink-muted focus:border-focus focus:outline-none sm:w-64"
              />
            </div>
          </div>
        )}

        {activeTab === "discrepancies" && (
          <button
            type="button"
            onClick={() =>
              onAskCopilot(
                selectedChannel
                  ? `Analyze all payment discrepancies on ${selectedChannel} and recommend which order should be flagged first.`
                  : "Which orders have the largest payment discrepancies right now, and can you flag the biggest duplicate charge for manual review?"
              )
            }
            className="flex items-center gap-1.5 border border-hairline bg-surface px-2.5 py-1 text-[11px] font-mono text-ink-secondary transition-colors hover:border-ink hover:text-ink"
          >
            <Sparkles className="h-3 w-3" />
            <span>Audit with Copilot</span>
          </button>
        )}

        {activeTab === "delays" && (
          <button
            type="button"
            onClick={() =>
              onAskCopilot(
                "What are the top reasons for delayed orders right now, and which low-stock SKUs are causing warehouse stockouts?"
              )
            }
            className="flex items-center gap-1.5 border border-hairline bg-surface px-2.5 py-1 text-[11px] font-mono text-ink-secondary transition-colors hover:border-ink hover:text-ink"
          >
            <Sparkles className="h-3 w-3" />
            <span>Trace Root Cause in Copilot</span>
          </button>
        )}

        {activeTab === "inventory" && (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onLowStockOnlyChange(true)}
                className={`border px-2.5 py-1 text-[11px] font-mono transition-colors ${
                  lowStockOnly
                    ? "border-ink bg-invert text-invert-fg"
                    : "border-hairline bg-surface text-ink-secondary hover:border-strong"
                }`}
              >
                Low Stock (≤ Reorder)
              </button>
              <button
                type="button"
                onClick={() => onLowStockOnlyChange(false)}
                className={`border px-2.5 py-1 text-[11px] font-mono transition-colors ${
                  !lowStockOnly
                    ? "border-ink bg-invert text-invert-fg"
                    : "border-hairline bg-surface text-ink-secondary hover:border-strong"
                }`}
              >
                All Catalog SKUs
              </button>
            </div>

            <select
              aria-label="Filter inventory by category"
              value={categoryFilter}
              onChange={(e) => onCategoryFilterChange(e.target.value)}
              className="h-7 border border-hairline bg-surface px-2 text-xs font-mono text-ink focus:border-focus focus:outline-none"
            >
              {INVENTORY_CATEGORIES.map((cat) => (
                <option key={cat || "all"} value={cat}>
                  {cat || "All Categories"}
                </option>
              ))}
            </select>
          </div>
        )}

        {activeTab === "reviews" && (
          <div className="flex flex-wrap items-center gap-1.5">
            {(["", "proposed", "approved", "rejected"] as const).map((st) => (
              <button
                key={st || "all"}
                type="button"
                onClick={() => onReviewStatusFilterChange(st)}
                className={`border px-2.5 py-1 text-[11px] font-mono uppercase transition-colors ${
                  reviewStatusFilter === st
                    ? "border-ink bg-invert text-invert-fg"
                    : "border-hairline bg-surface text-ink-secondary hover:border-strong hover:text-ink"
                }`}
              >
                {st === "" ? "All Reviews" : st}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Tab Panel Body */}
      <div
        role="tabpanel"
        aria-labelledby={`tab-${activeTab}`}
        className="min-h-0 flex-1 overflow-auto"
      >
        {/* =============================================================== */}
        {/* 1. PAYMENT DISCREPANCIES VIEW                                   */}
        {/* =============================================================== */}
        {activeTab === "discrepancies" && (
          <div
            tabIndex={0}
            role="region"
            aria-label="Payment discrepancies table"
            className="min-w-full"
          >
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 border-b border-hairline bg-subtle text-[11px] font-mono uppercase tracking-wider text-ink-muted">
                <tr>
                  <th className="px-4 py-2.5 font-medium sm:px-6">Order</th>
                  <th className="px-3 py-2.5 font-medium">Channel</th>
                  <th className="px-3 py-2.5 font-medium">Customer</th>
                  <th className="px-3 py-2.5 font-medium text-right">Order Total</th>
                  <th className="px-3 py-2.5 font-medium text-right">Captured</th>
                  <th className="px-3 py-2.5 font-medium text-right">Net Delta</th>
                  <th className="px-3 py-2.5 font-medium">Anomaly</th>
                  <th className="px-4 py-2.5 font-medium text-right sm:px-6">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline bg-surface">
                {discrepancies.length === 0 && !loading && (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-6 py-12 text-center text-xs font-mono text-ink-muted"
                    >
                      No payment discrepancies match the active filter.
                    </td>
                  </tr>
                )}
                {discrepancies.map((item) => (
                  <tr
                    key={item.order_id}
                    className="group transition-colors hover:bg-hover/60"
                  >
                    <td className="px-4 py-3 font-mono sm:px-6">
                      <OrderChip
                        orderId={item.order_id}
                        onClick={() => onInspectOrder(item.order_id)}
                      />
                    </td>
                    <td className="px-3 py-3">
                      <ChannelBadge channel={item.channel} />
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-medium text-ink">
                        {item.customer_name}
                      </div>
                      <div className="text-[11px] text-ink-muted">
                        {item.customer_city} · {item.order_status}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-ink-secondary">
                      {formatMoney(item.order_total)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-ink">
                      {formatMoney(item.captured_amount)}
                      <div className="text-[10px] text-ink-muted">
                        {item.captured_payments_count} captured
                        {item.failed_payments_count > 0
                          ? ` · ${item.failed_payments_count} failed`
                          : ""}
                      </div>
                    </td>
                    <td
                      className={`px-3 py-3 text-right font-mono font-medium tabular-nums ${
                        item.delta_amount > 0 ? "text-warning" : "text-critical"
                      }`}
                    >
                      {formatSignedDelta(item.delta_amount)}
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={`inline-flex items-center gap-1.5 border px-2 py-0.5 text-[10px] font-mono ${
                          item.discrepancy_type === "OVERCHARGED_DUPLICATE"
                            ? "border-warning-border bg-warning-bg text-warning"
                            : "border-critical-border bg-critical-bg text-critical"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            item.discrepancy_type === "OVERCHARGED_DUPLICATE"
                              ? "bg-warning"
                              : "bg-critical"
                          }`}
                        />
                        {formatDiscrepancyLabel(item.discrepancy_type)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right sm:px-6">
                      {item.has_active_review ? (
                        <button
                          type="button"
                          onClick={() => onSelectTab("reviews")}
                          className="border border-hairline bg-subtle px-2 py-1 text-[10px] font-mono text-ink-secondary hover:border-strong hover:text-ink"
                        >
                          IN REVIEW
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            onAskCopilot(
                              `Inspect order #${item.order_id} (${item.discrepancy_type} on ${item.channel}) and propose a manual review with the exact payment discrepancy figures.`
                            )
                          }
                          className="border border-hairline bg-surface px-2 py-1 text-[10px] font-mono text-ink transition-colors hover:border-ink hover:bg-invert hover:text-invert-fg"
                        >
                          FLAG VIA AI ↗
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* =============================================================== */}
        {/* 2. SLA DELAYS VIEW + MONOCHROME REASON BAR BREAKDOWN            */}
        {/* =============================================================== */}
        {activeTab === "delays" && (
          <div>
            {delayedData && delayedData.reason_breakdown.length > 0 && (
              <div className="border-b border-hairline bg-surface p-4 sm:px-6">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-ink-muted">
                    Root-Cause Distribution ({delayedData.total_delayed} SLA Breaches)
                  </span>
                  <span className="text-[11px] font-mono text-ink-muted">
                    Click a reason to filter rows
                  </span>
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {delayedData.reason_breakdown.map((bucket) => {
                    const widthPct = Math.round(
                      (bucket.delayed_count / maxReasonCount) * 100
                    );
                    const active = selectedDelayReason === bucket.delay_reason;
                    return (
                      <button
                        key={bucket.delay_reason}
                        type="button"
                        onClick={() =>
                          setSelectedDelayReason(
                            active ? "" : bucket.delay_reason
                          )
                        }
                        className={`flex flex-col gap-1.5 border p-3 text-left transition-colors ${
                          active
                            ? "border-ink bg-subtle"
                            : "border-hairline bg-canvas hover:border-strong"
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs font-mono">
                          <span className="font-medium uppercase text-ink">
                            {formatDelayReason(bucket.delay_reason)}
                          </span>
                          <span className="tabular-nums text-ink-secondary">
                            {bucket.delayed_count} orders · avg{" "}
                            {bucket.avg_hours_overdue}h
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-subtle">
                          <div
                            style={{ width: `${widthPct}%` }}
                            className="h-full bg-ink transition-all duration-300"
                          />
                        </div>
                        <div className="flex items-center justify-between text-[10px] font-mono text-ink-muted">
                          <span>
                            Channels: {bucket.affected_channels.join(", ")}
                          </span>
                          <span>Max {bucket.max_hours_overdue}h overdue</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div
              tabIndex={0}
              role="region"
              aria-label="SLA delayed orders table"
            >
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-hairline bg-subtle text-[11px] font-mono uppercase tracking-wider text-ink-muted">
                  <tr>
                    <th className="px-4 py-2.5 font-medium sm:px-6">Order</th>
                    <th className="px-3 py-2.5 font-medium">Channel</th>
                    <th className="px-3 py-2.5 font-medium">Customer</th>
                    <th className="px-3 py-2.5 font-medium">Delay Reason</th>
                    <th className="px-3 py-2.5 font-medium text-right">
                      Overdue
                    </th>
                    <th className="px-3 py-2.5 font-medium text-right">Amount</th>
                    <th className="px-4 py-2.5 font-medium text-right sm:px-6">
                      Review
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline bg-surface">
                  {filteredDelayedOrders.length === 0 && !loading && (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-6 py-12 text-center text-xs font-mono text-ink-muted"
                      >
                        No delayed orders match the active filter.
                      </td>
                    </tr>
                  )}
                  {filteredDelayedOrders.map((order) => (
                    <tr
                      key={order.order_id}
                      className="transition-colors hover:bg-hover/60"
                    >
                      <td className="px-4 py-3 font-mono sm:px-6">
                        <OrderChip
                          orderId={order.order_id}
                          onClick={() => onInspectOrder(order.order_id)}
                        />
                      </td>
                      <td className="px-3 py-3">
                        <ChannelBadge channel={order.channel} />
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-medium text-ink">
                          {order.customer_name}
                        </div>
                        <div className="text-[11px] text-ink-muted">
                          {order.customer_city} · {order.status}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <span className="inline-flex items-center gap-1.5 border border-warning-border bg-warning-bg px-2 py-0.5 text-[10px] font-mono uppercase text-warning">
                          <span className="h-1.5 w-1.5 rounded-full bg-warning" />
                          {formatDelayReason(order.delay_reason)}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-medium tabular-nums text-warning">
                        +{order.hours_overdue}h
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-ink-secondary">
                        {formatMoney(order.total_amount)}
                      </td>
                      <td className="px-4 py-3 text-right sm:px-6">
                        {order.has_active_review ? (
                          <span className="border border-hairline bg-subtle px-2 py-1 text-[10px] font-mono text-ink-muted">
                            FLAGGED
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              onAskCopilot(
                                `Flag delayed order #${order.order_id} (${order.hours_overdue}h overdue due to ${order.delay_reason} on ${order.channel}) for manual review.`
                              )
                            }
                            className="border border-hairline bg-surface px-2 py-1 text-[10px] font-mono text-ink transition-colors hover:border-ink hover:bg-invert hover:text-invert-fg"
                          >
                            ESCALATE ↗
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* =============================================================== */}
        {/* 3. ALL ORDERS FEED                                              */}
        {/* =============================================================== */}
        {activeTab === "orders" && (
          <div tabIndex={0} role="region" aria-label="Orders table">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 border-b border-hairline bg-subtle text-[11px] font-mono uppercase tracking-wider text-ink-muted">
                <tr>
                  <th className="px-4 py-2.5 font-medium sm:px-6">Order</th>
                  <th className="px-3 py-2.5 font-medium">Channel</th>
                  <th className="px-3 py-2.5 font-medium">Customer</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-3 py-2.5 font-medium text-right">Total</th>
                  <th className="px-3 py-2.5 font-medium">Health</th>
                  <th className="px-4 py-2.5 font-medium text-right sm:px-6">
                    Created
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline bg-surface">
                {orders.length === 0 && !loading && (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-6 py-12 text-center text-xs font-mono text-ink-muted"
                    >
                      No orders match your search or filters.
                    </td>
                  </tr>
                )}
                {orders.map((order) => (
                  <tr
                    key={order.id}
                    className="transition-colors hover:bg-hover/60"
                  >
                    <td className="px-4 py-3 font-mono sm:px-6">
                      <OrderChip
                        orderId={order.id}
                        onClick={() => onInspectOrder(order.id)}
                      />
                    </td>
                    <td className="px-3 py-3">
                      <ChannelBadge channel={order.channel} />
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-medium text-ink">
                        {order.customer_name}
                      </div>
                      <div className="text-[11px] text-ink-muted">
                        {order.customer_city}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <span className="border border-hairline bg-subtle px-2 py-0.5 text-[10px] font-mono uppercase text-ink-secondary">
                        {order.status}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-ink">
                      {formatMoney(order.total_amount)}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                        {order.has_discrepancy && (
                          <span className="inline-flex items-center gap-1 border border-critical-border bg-critical-bg px-1.5 py-0.5 text-critical">
                            <span className="h-1.5 w-1.5 rounded-full bg-critical" />
                            PAYMENT
                          </span>
                        )}
                        {order.is_overdue && (
                          <span className="inline-flex items-center gap-1 border border-warning-border bg-warning-bg px-1.5 py-0.5 text-warning">
                            <span className="h-1.5 w-1.5 rounded-full bg-warning" />
                            SLA
                          </span>
                        )}
                        {!order.has_discrepancy &&
                          !order.is_overdue &&
                          order.status !== "cancelled" && (
                            <span className="inline-flex items-center gap-1 text-ink-muted">
                              <span className="h-1.5 w-1.5 rounded-full bg-ok" />
                              OK
                            </span>
                          )}
                        {order.review_status && (
                          <span className="border border-hairline bg-subtle px-1.5 py-0.5 uppercase text-ink-secondary">
                            REV:{order.review_status}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[11px] text-ink-muted tabular-nums sm:px-6">
                      {formatTimestamp(order.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* =============================================================== */}
        {/* 4. INVENTORY & STOCKOUTS VIEW                                   */}
        {/* =============================================================== */}
        {activeTab === "inventory" && (
          <div tabIndex={0} role="region" aria-label="Inventory stock table">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 border-b border-hairline bg-subtle text-[11px] font-mono uppercase tracking-wider text-ink-muted">
                <tr>
                  <th className="px-4 py-2.5 font-medium sm:px-6">SKU</th>
                  <th className="px-3 py-2.5 font-medium">Product</th>
                  <th className="px-3 py-2.5 font-medium">Stock vs Reorder</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-3 py-2.5 font-medium text-right">Unit Cost</th>
                  <th className="px-4 py-2.5 font-medium text-right sm:px-6">
                    SLA Impact
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline bg-surface">
                {inventory.map((sku) => {
                  const ratio = Math.min(
                    100,
                    Math.round(
                      (sku.quantity / Math.max(sku.reorder_level * 2, 1)) * 100
                    )
                  );
                  const isLow = sku.quantity <= sku.reorder_level;
                  return (
                    <tr
                      key={sku.id}
                      className="transition-colors hover:bg-hover/60"
                    >
                      <td className="px-4 py-3 font-mono font-medium text-ink sm:px-6">
                        {sku.sku}
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-medium text-ink">{sku.name}</div>
                        <div className="text-[11px] text-ink-muted">
                          {sku.category}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2.5 font-mono tabular-nums">
                          <div className="h-1.5 w-20 border border-hairline bg-subtle">
                            <div
                              style={{ width: `${ratio}%` }}
                              className={`h-full ${
                                sku.is_out_of_stock
                                  ? "bg-critical"
                                  : isLow
                                    ? "bg-warning"
                                    : "bg-ink"
                              }`}
                            />
                          </div>
                          <span className="text-ink">
                            {sku.quantity}{" "}
                            <span className="text-ink-muted">
                              / {sku.reorder_level}
                            </span>
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        {sku.is_out_of_stock ? (
                          <span className="inline-flex items-center gap-1.5 border border-critical-border bg-critical-bg px-2 py-0.5 text-[10px] font-mono text-critical">
                            <span className="h-1.5 w-1.5 rounded-full bg-critical" />
                            STOCKOUT (0)
                          </span>
                        ) : isLow ? (
                          <span className="inline-flex items-center gap-1.5 border border-warning-border bg-warning-bg px-2 py-0.5 text-[10px] font-mono text-warning">
                            <span className="h-1.5 w-1.5 rounded-full bg-warning" />
                            LOW STOCK
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-[10px] font-mono text-ink-muted">
                            <span className="h-1.5 w-1.5 rounded-full bg-ok" />
                            HEALTHY
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-ink-secondary">
                        {formatMoney(sku.cost)}
                      </td>
                      <td className="px-4 py-3 text-right sm:px-6">
                        {sku.impacted_delayed_orders > 0 ? (
                          <button
                            type="button"
                            onClick={() =>
                              onAskCopilot(
                                `Which delayed orders are impacted by out-of-stock ${sku.sku} (${sku.name})?`
                              )
                            }
                            className="border border-critical-border bg-critical-bg px-2 py-0.5 text-[10px] font-mono text-critical transition-colors hover:border-critical"
                          >
                            {sku.impacted_delayed_orders} DELAYED ORDERS ↗
                          </button>
                        ) : (
                          <span className="font-mono text-[11px] text-ink-muted">
                            —
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* =============================================================== */}
        {/* 5. HUMAN-IN-THE-LOOP MANUAL REVIEWS QUEUE                       */}
        {/* =============================================================== */}
        {activeTab === "reviews" && (
          <div tabIndex={0} role="region" aria-label="Manual reviews queue">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 border-b border-hairline bg-subtle text-[11px] font-mono uppercase tracking-wider text-ink-muted">
                <tr>
                  <th className="px-4 py-2.5 font-medium sm:px-6">Ticket</th>
                  <th className="px-3 py-2.5 font-medium">Order</th>
                  <th className="px-3 py-2.5 font-medium">Reason</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium text-right sm:px-6">
                    Decision / Timestamp
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline bg-surface">
                {reviews.length === 0 && !loading && (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-6 py-12 text-center text-xs font-mono text-ink-muted"
                    >
                      No manual review tickets in this state.
                    </td>
                  </tr>
                )}
                {reviews.map((rev) => {
                  const busy = resolvingReviewId === rev.id;
                  return (
                    <tr
                      key={rev.id}
                      className="transition-colors hover:bg-hover/60"
                    >
                      <td className="px-4 py-3 font-mono text-ink-muted tabular-nums sm:px-6">
                        REV-{rev.id}
                        <div className="text-[10px]">
                          {formatRelativeAge(rev.created_at)}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          <OrderChip
                            orderId={rev.order_id}
                            onClick={() => onInspectOrder(rev.order_id)}
                          />
                          {rev.order_channel && (
                            <ChannelBadge channel={rev.order_channel} />
                          )}
                        </div>
                        {rev.customer_name && (
                          <div className="mt-0.5 text-[11px] text-ink-muted">
                            {rev.customer_name}
                            {rev.order_total != null
                              ? ` · ${formatMoney(rev.order_total)}`
                              : ""}
                          </div>
                        )}
                      </td>
                      <td className="max-w-md px-3 py-3 leading-relaxed text-ink">
                        {rev.reason}
                      </td>
                      <td className="px-3 py-3">
                        <ReviewStatusBadge status={rev.status} />
                      </td>
                      <td className="px-4 py-3 text-right sm:px-6">
                        {rev.status === "proposed" ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onResolveReview(rev.id, "approve")}
                              className="inline-flex items-center gap-1 border border-ink bg-invert px-2.5 py-1 text-[11px] font-mono font-medium text-invert-fg transition-opacity hover:opacity-90 disabled:opacity-50"
                            >
                              <Check className="h-3 w-3" />
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onResolveReview(rev.id, "reject")}
                              className="inline-flex items-center gap-1 border border-hairline bg-surface px-2.5 py-1 text-[11px] font-mono text-ink-secondary transition-colors hover:border-strong hover:text-ink disabled:opacity-50"
                            >
                              <X className="h-3 w-3" />
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                            {rev.resolved_at
                              ? formatTimestamp(rev.resolved_at)
                              : "—"}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function OrderChip({
  orderId,
  onClick,
}: {
  orderId: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 border border-hairline bg-subtle px-1.5 py-0.5 text-xs font-mono font-medium tabular-nums text-ink transition-colors hover:border-ink hover:bg-invert hover:text-invert-fg"
    >
      <span>#{orderId}</span>
      <ArrowUpRight className="h-3 w-3 opacity-70" />
    </button>
  );
}

export function ChannelBadge({ channel }: { channel: string }) {
  return (
    <span className="inline-flex items-center gap-1 border border-hairline bg-canvas px-1.5 py-0.5 text-[10px] font-mono text-ink-secondary">
      <span className="font-semibold text-ink">[{channelMonogram(channel)}]</span>
      <span>{channel}</span>
    </span>
  );
}

export function ReviewStatusBadge({ status }: { status: ReviewStatusType }) {
  if (status === "proposed") {
    return (
      <span className="inline-flex items-center gap-1.5 border border-warning-border bg-warning-bg px-2 py-0.5 text-[10px] font-mono uppercase text-warning">
        <span className="h-1.5 w-1.5 rounded-full bg-warning" />
        PROPOSED
      </span>
    );
  }
  if (status === "approved") {
    return (
      <span className="inline-flex items-center gap-1.5 border border-ok-border bg-ok-bg px-2 py-0.5 text-[10px] font-mono uppercase text-ok">
        <span className="h-1.5 w-1.5 rounded-full bg-ok" />
        APPROVED
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 border border-hairline bg-subtle px-2 py-0.5 text-[10px] font-mono uppercase text-ink-muted">
      REJECTED
    </span>
  );
}
