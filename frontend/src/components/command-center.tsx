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
  formatChannelName,
  formatDelayReason,
  formatDiscrepancyLabel,
  formatMoney,
  formatOrderStatus,
  formatRelativeAge,
  formatSignedDelta,
  formatTimestamp,
} from "@/lib/format";
import { cn } from "@/lib/utils";

interface CommandCenterProps {
  activeTab: Exclude<ActiveTab, "overview">;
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

const VIEW_HEADERS: Record<
  Exclude<ActiveTab, "overview">,
  { title: string; subtitle: string }
> = {
  discrepancies: {
    title: "Payment Discrepancies",
    subtitle:
      "Orders where captured gateway payments differ from the order total",
  },
  delays: {
    title: "SLA Delayed Orders",
    subtitle:
      "Active in-flight orders past their promised fulfillment deadline",
  },
  orders: {
    title: "Multi-Channel Orders",
    subtitle: "Live order ledger across Noon, Amazon, and Website",
  },
  inventory: {
    title: "Inventory & Stock Health",
    subtitle:
      "Catalog stock levels, reorder thresholds, and delayed-order impact",
  },
  reviews: {
    title: "Manual Review Queue",
    subtitle:
      "Human-in-the-loop review proposals awaiting explicit operator approval",
  },
};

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

  const filteredDelayedOrders =
    delayedData?.orders.filter(
      (o) => !selectedDelayReason || o.delay_reason === selectedDelayReason
    ) ?? [];

  const maxReasonCount = Math.max(
    1,
    ...(delayedData?.reason_breakdown.map((b) => b.delayed_count) ?? [1])
  );

  const meta = VIEW_HEADERS[activeTab];

  return (
    <div className="space-y-5 p-4 sm:p-6">
      {/* Delay Root-Cause Summary Cards (when on SLA Delays view) */}
      {activeTab === "delays" &&
        delayedData &&
        delayedData.reason_breakdown.length > 0 && (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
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
                    setSelectedDelayReason(active ? "" : bucket.delay_reason)
                  }
                  className={cn(
                    "card-elevated flex flex-col justify-between rounded-2xl p-4 text-left transition-all",
                    active
                      ? "ring-2 ring-focus"
                      : "hover:border-strong"
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-ink">
                      {formatDelayReason(bucket.delay_reason)}
                    </span>
                    <span className="rounded-full bg-amber-500/10 px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-amber-600 dark:text-amber-400">
                      {bucket.delayed_count}
                    </span>
                  </div>
                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-subtle">
                    <div
                      style={{ width: `${widthPct}%` }}
                      className="h-full rounded-full bg-ink transition-all duration-300"
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs text-ink-muted">
                    <span>
                      {bucket.affected_channels
                        .map((c) => formatChannelName(c))
                        .join(", ")}
                    </span>
                    <span className="font-mono tabular-nums">
                      Avg {bucket.avg_hours_overdue}h
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}

      {/* Main Elevated Data Card */}
      <section className="card-elevated overflow-hidden rounded-2xl">
        {/* Card Header + Filter Bar */}
        <div className="flex flex-col gap-4 border-b border-hairline p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <h1 className="text-base font-semibold tracking-tight text-ink">
              {meta.title}
            </h1>
            <p className="mt-0.5 text-xs text-ink-muted">{meta.subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(activeTab === "discrepancies" ||
              activeTab === "delays" ||
              activeTab === "orders") && (
              <div className="inline-flex rounded-xl border border-hairline bg-subtle p-1">
                {(["", "noon", "amazon", "website"] as const).map((ch) => (
                  <button
                    key={ch || "all"}
                    type="button"
                    onClick={() => onSelectChannel(ch)}
                    className={cn(
                      "rounded-lg px-2.5 py-1 text-xs font-medium transition-colors",
                      selectedChannel === ch
                        ? "bg-surface text-ink shadow-2xs"
                        : "text-ink-muted hover:text-ink"
                    )}
                  >
                    {ch === "" ? "All" : formatChannelName(ch)}
                  </button>
                ))}
              </div>
            )}

            {activeTab === "delays" && selectedDelayReason && (
              <button
                type="button"
                onClick={() => setSelectedDelayReason("")}
                className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-subtle px-2.5 py-1.5 text-xs font-medium text-ink"
              >
                <span>{formatDelayReason(selectedDelayReason)}</span>
                <X className="h-3 w-3 text-ink-muted" />
              </button>
            )}

            {activeTab === "orders" && (
              <>
                <select
                  aria-label="Filter orders by status"
                  value={orderStatusFilter}
                  onChange={(e) =>
                    onOrderStatusFilterChange(
                      e.target.value as OrderStatusType | ""
                    )
                  }
                  className="h-8 rounded-lg border border-hairline bg-surface px-2.5 text-xs text-ink focus:border-focus focus:outline-none"
                >
                  <option value="">All statuses</option>
                  <option value="pending">Pending</option>
                  <option value="processing">Processing</option>
                  <option value="shipped">Shipped</option>
                  <option value="delivered">Delivered</option>
                  <option value="cancelled">Cancelled</option>
                </select>

                <div className="relative flex items-center">
                  <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-ink-muted" />
                  <input
                    type="search"
                    value={orderSearch}
                    onChange={(e) => onOrderSearchChange(e.target.value)}
                    placeholder="Search #1042, customer, city..."
                    aria-label="Search orders"
                    className="h-8 w-52 rounded-lg border border-hairline bg-surface pl-8 pr-3 text-xs text-ink placeholder:text-ink-muted focus:border-focus focus:outline-none sm:w-60"
                  />
                </div>
              </>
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
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 text-xs font-medium text-ink transition-colors hover:bg-hover"
              >
                <Sparkles className="h-3.5 w-3.5 text-ink-muted" />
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
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 text-xs font-medium text-ink transition-colors hover:bg-hover"
              >
                <Sparkles className="h-3.5 w-3.5 text-ink-muted" />
                <span>Analyze Root Cause</span>
              </button>
            )}

            {activeTab === "inventory" && (
              <>
                <div className="inline-flex rounded-xl border border-hairline bg-subtle p-1">
                  <button
                    type="button"
                    onClick={() => onLowStockOnlyChange(true)}
                    className={cn(
                      "rounded-lg px-2.5 py-1 text-xs font-medium transition-colors",
                      lowStockOnly
                        ? "bg-surface text-ink shadow-2xs"
                        : "text-ink-muted hover:text-ink"
                    )}
                  >
                    Low Stock
                  </button>
                  <button
                    type="button"
                    onClick={() => onLowStockOnlyChange(false)}
                    className={cn(
                      "rounded-lg px-2.5 py-1 text-xs font-medium transition-colors",
                      !lowStockOnly
                        ? "bg-surface text-ink shadow-2xs"
                        : "text-ink-muted hover:text-ink"
                    )}
                  >
                    All SKUs
                  </button>
                </div>

                <select
                  aria-label="Filter inventory by category"
                  value={categoryFilter}
                  onChange={(e) => onCategoryFilterChange(e.target.value)}
                  className="h-8 rounded-lg border border-hairline bg-surface px-2.5 text-xs text-ink focus:border-focus focus:outline-none"
                >
                  {INVENTORY_CATEGORIES.map((cat) => (
                    <option key={cat || "all"} value={cat}>
                      {cat || "All categories"}
                    </option>
                  ))}
                </select>
              </>
            )}

            {activeTab === "reviews" && (
              <div className="inline-flex rounded-xl border border-hairline bg-subtle p-1">
                {(["", "proposed", "approved", "rejected"] as const).map(
                  (st) => (
                    <button
                      key={st || "all"}
                      type="button"
                      onClick={() => onReviewStatusFilterChange(st)}
                      className={cn(
                        "rounded-lg px-2.5 py-1 text-xs font-medium capitalize transition-colors",
                        reviewStatusFilter === st
                          ? "bg-surface text-ink shadow-2xs"
                          : "text-ink-muted hover:text-ink"
                      )}
                    >
                      {st === "" ? "All" : st}
                    </button>
                  )
                )}
              </div>
            )}
          </div>
        </div>

        {/* =============================================================== */}
        {/* 1. PAYMENT DISCREPANCIES TABLE                                  */}
        {/* =============================================================== */}
        {activeTab === "discrepancies" && (
          <div
            tabIndex={0}
            role="region"
            aria-label="Payment discrepancies table"
            className="overflow-x-auto"
          >
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-hairline bg-subtle/40 text-xs text-ink-muted">
                <tr>
                  <th className="px-6 py-3 font-medium">Order</th>
                  <th className="px-4 py-3 font-medium">Channel</th>
                  <th className="px-4 py-3 font-medium">Customer</th>
                  <th className="px-4 py-3 font-medium text-right">
                    Order Total
                  </th>
                  <th className="px-4 py-3 font-medium text-right">Captured</th>
                  <th className="px-4 py-3 font-medium text-right">Variance</th>
                  <th className="px-4 py-3 font-medium">Issue</th>
                  <th className="px-6 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline text-[13px]">
                {discrepancies.length === 0 && !loading && (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-6 py-12 text-center text-sm text-ink-muted"
                    >
                      No payment discrepancies match the selected filter.
                    </td>
                  </tr>
                )}
                {discrepancies.map((item) => (
                  <tr
                    key={item.order_id}
                    className="transition-colors hover:bg-hover/40"
                  >
                    <td className="px-6 py-3.5">
                      <OrderChip
                        orderId={item.order_id}
                        onClick={() => onInspectOrder(item.order_id)}
                      />
                    </td>
                    <td className="px-4 py-3.5">
                      <ChannelBadge channel={item.channel} />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-medium text-ink">
                        {item.customer_name}
                      </div>
                      <div className="text-xs text-ink-muted">
                        {item.customer_city} ·{" "}
                        {formatOrderStatus(item.order_status)}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-ink-secondary">
                      {formatMoney(item.order_total)}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="font-mono text-xs tabular-nums text-ink">
                        {formatMoney(item.captured_amount)}
                      </div>
                      <div className="text-[11px] text-ink-muted">
                        {item.captured_payments_count} captured
                        {item.failed_payments_count > 0
                          ? `, ${item.failed_payments_count} failed`
                          : ""}
                      </div>
                    </td>
                    <td
                      className={cn(
                        "px-4 py-3.5 text-right font-mono text-xs font-medium tabular-nums",
                        item.delta_amount > 0
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-red-600 dark:text-red-400"
                      )}
                    >
                      {formatSignedDelta(item.delta_amount)}
                    </td>
                    <td className="px-4 py-3.5">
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
                    <td className="px-6 py-3.5 text-right">
                      {item.has_active_review ? (
                        <button
                          type="button"
                          onClick={() => onSelectTab("reviews")}
                          className="rounded-lg border border-hairline bg-subtle px-2.5 py-1 text-xs font-medium text-ink-secondary transition-colors hover:text-ink"
                        >
                          In review
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            onAskCopilot(
                              `Inspect order #${item.order_id} (${item.discrepancy_type} on ${item.channel}) and propose a manual review with the exact payment discrepancy figures.`
                            )
                          }
                          className="rounded-lg border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:bg-hover"
                        >
                          Flag with AI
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
        {/* 2. SLA DELAYED ORDERS TABLE                                     */}
        {/* =============================================================== */}
        {activeTab === "delays" && (
          <div
            tabIndex={0}
            role="region"
            aria-label="SLA delayed orders table"
            className="overflow-x-auto"
          >
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-hairline bg-subtle/40 text-xs text-ink-muted">
                <tr>
                  <th className="px-6 py-3 font-medium">Order</th>
                  <th className="px-4 py-3 font-medium">Channel</th>
                  <th className="px-4 py-3 font-medium">Customer</th>
                  <th className="px-4 py-3 font-medium">Delay Reason</th>
                  <th className="px-4 py-3 font-medium text-right">Overdue</th>
                  <th className="px-4 py-3 font-medium text-right">Amount</th>
                  <th className="px-6 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline text-[13px]">
                {filteredDelayedOrders.length === 0 && !loading && (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-6 py-12 text-center text-sm text-ink-muted"
                    >
                      No delayed orders match the selected filter.
                    </td>
                  </tr>
                )}
                {filteredDelayedOrders.map((order) => (
                  <tr
                    key={order.order_id}
                    className="transition-colors hover:bg-hover/40"
                  >
                    <td className="px-6 py-3.5">
                      <OrderChip
                        orderId={order.order_id}
                        onClick={() => onInspectOrder(order.order_id)}
                      />
                    </td>
                    <td className="px-4 py-3.5">
                      <ChannelBadge channel={order.channel} />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-medium text-ink">
                        {order.customer_name}
                      </div>
                      <div className="text-xs text-ink-muted">
                        {order.customer_city} ·{" "}
                        {formatOrderStatus(order.status)}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="inline-flex items-center rounded-full bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-600 dark:text-amber-400">
                        {formatDelayReason(order.delay_reason)}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs font-medium tabular-nums text-amber-600 dark:text-amber-400">
                      +{order.hours_overdue}h
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-ink-secondary">
                      {formatMoney(order.total_amount)}
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      {order.has_active_review ? (
                        <span className="rounded-lg bg-subtle px-2.5 py-1 text-xs text-ink-muted">
                          Flagged
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            onAskCopilot(
                              `Flag delayed order #${order.order_id} (${order.hours_overdue}h overdue due to ${order.delay_reason} on ${order.channel}) for manual review.`
                            )
                          }
                          className="rounded-lg border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:bg-hover"
                        >
                          Escalate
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
        {/* 3. ALL ORDERS TABLE                                             */}
        {/* =============================================================== */}
        {activeTab === "orders" && (
          <div
            tabIndex={0}
            role="region"
            aria-label="Orders table"
            className="overflow-x-auto"
          >
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-hairline bg-subtle/40 text-xs text-ink-muted">
                <tr>
                  <th className="px-6 py-3 font-medium">Order</th>
                  <th className="px-4 py-3 font-medium">Channel</th>
                  <th className="px-4 py-3 font-medium">Customer</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Amount</th>
                  <th className="px-4 py-3 font-medium">Health</th>
                  <th className="px-6 py-3 font-medium text-right">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline text-[13px]">
                {orders.length === 0 && !loading && (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-6 py-12 text-center text-sm text-ink-muted"
                    >
                      No orders match your search or filters.
                    </td>
                  </tr>
                )}
                {orders.map((order) => (
                  <tr
                    key={order.id}
                    className="transition-colors hover:bg-hover/40"
                  >
                    <td className="px-6 py-3.5">
                      <OrderChip
                        orderId={order.id}
                        onClick={() => onInspectOrder(order.id)}
                      />
                    </td>
                    <td className="px-4 py-3.5">
                      <ChannelBadge channel={order.channel} />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-medium text-ink">
                        {order.customer_name}
                      </div>
                      <div className="text-xs text-ink-muted">
                        {order.customer_city}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="inline-flex items-center rounded-full border border-hairline bg-subtle px-2.5 py-0.5 text-xs font-medium text-ink-secondary">
                        {formatOrderStatus(order.status)}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-ink">
                      {formatMoney(order.total_amount)}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {order.has_discrepancy && (
                          <span className="rounded-full bg-red-500/10 px-2.5 py-0.5 text-xs font-medium text-red-600 dark:text-red-400">
                            Payment issue
                          </span>
                        )}
                        {order.is_overdue && (
                          <span className="rounded-full bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-600 dark:text-amber-400">
                            SLA overdue
                          </span>
                        )}
                        {!order.has_discrepancy &&
                          !order.is_overdue &&
                          order.status !== "cancelled" && (
                            <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                              Healthy
                            </span>
                          )}
                        {order.review_status && (
                          <span className="rounded-full border border-hairline bg-subtle px-2 py-0.5 text-[11px] capitalize text-ink-secondary">
                            Review: {order.review_status}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-3.5 text-right text-xs text-ink-muted">
                      {formatTimestamp(order.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* =============================================================== */}
        {/* 4. INVENTORY & STOCK HEALTH TABLE                               */}
        {/* =============================================================== */}
        {activeTab === "inventory" && (
          <div
            tabIndex={0}
            role="region"
            aria-label="Inventory stock table"
            className="overflow-x-auto"
          >
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-hairline bg-subtle/40 text-xs text-ink-muted">
                <tr>
                  <th className="px-6 py-3 font-medium">SKU</th>
                  <th className="px-4 py-3 font-medium">Product</th>
                  <th className="px-4 py-3 font-medium">Stock Level</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">
                    Unit Cost
                  </th>
                  <th className="px-6 py-3 font-medium text-right">
                    SLA Impact
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline text-[13px]">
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
                      className="transition-colors hover:bg-hover/40"
                    >
                      <td className="px-6 py-3.5 font-mono text-xs font-medium text-ink">
                        {sku.sku}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-ink">{sku.name}</div>
                        <div className="text-xs text-ink-muted">
                          {sku.category}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="h-2 w-24 overflow-hidden rounded-full bg-subtle">
                            <div
                              style={{ width: `${ratio}%` }}
                              className={cn(
                                "h-full rounded-full",
                                sku.is_out_of_stock
                                  ? "bg-red-500"
                                  : isLow
                                    ? "bg-amber-500"
                                    : "bg-ink"
                              )}
                            />
                          </div>
                          <span className="font-mono text-xs tabular-nums text-ink">
                            {sku.quantity}{" "}
                            <span className="text-ink-muted">
                              / {sku.reorder_level}
                            </span>
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        {sku.is_out_of_stock ? (
                          <span className="inline-flex items-center rounded-full bg-red-500/10 px-2.5 py-0.5 text-xs font-medium text-red-600 dark:text-red-400">
                            Out of stock
                          </span>
                        ) : isLow ? (
                          <span className="inline-flex items-center rounded-full bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-600 dark:text-amber-400">
                            Low stock
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                            In stock
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-ink-secondary">
                        {formatMoney(sku.cost)}
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        {sku.impacted_delayed_orders > 0 ? (
                          <button
                            type="button"
                            onClick={() =>
                              onAskCopilot(
                                `Which delayed orders are impacted by ${sku.sku} (${sku.name})?`
                              )
                            }
                            className="rounded-full bg-red-500/10 px-2.5 py-1 text-xs font-medium text-red-600 transition-colors hover:bg-red-500/15 dark:text-red-400"
                          >
                            {sku.impacted_delayed_orders} delayed orders →
                          </button>
                        ) : (
                          <span className="text-xs text-ink-muted">—</span>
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
        {/* 5. MANUAL REVIEW QUEUE TABLE                                    */}
        {/* =============================================================== */}
        {activeTab === "reviews" && (
          <div
            tabIndex={0}
            role="region"
            aria-label="Manual reviews queue"
            className="overflow-x-auto"
          >
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-hairline bg-subtle/40 text-xs text-ink-muted">
                <tr>
                  <th className="px-6 py-3 font-medium">Created</th>
                  <th className="px-4 py-3 font-medium">Order</th>
                  <th className="px-4 py-3 font-medium">Reason</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-6 py-3 font-medium text-right">Decision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline text-[13px]">
                {reviews.length === 0 && !loading && (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-6 py-12 text-center text-sm text-ink-muted"
                    >
                      No manual review requests in this state.
                    </td>
                  </tr>
                )}
                {reviews.map((rev) => {
                  const busy = resolvingReviewId === rev.id;
                  return (
                    <tr
                      key={rev.id}
                      className="transition-colors hover:bg-hover/40"
                    >
                      <td className="px-6 py-3.5 text-xs text-ink-muted">
                        <div className="font-medium text-ink-secondary">
                          {formatRelativeAge(rev.created_at)}
                        </div>
                        <div>{formatTimestamp(rev.created_at)}</div>
                      </td>
                      <td className="px-4 py-3.5">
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
                          <div className="mt-1 text-xs text-ink-muted">
                            {rev.customer_name}
                            {rev.order_total != null && (
                              <span className="font-mono tabular-nums">
                                {" · "}
                                {formatMoney(rev.order_total)}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="max-w-md px-4 py-3.5 leading-relaxed text-ink">
                        {rev.reason}
                      </td>
                      <td className="px-4 py-3.5">
                        <ReviewStatusBadge status={rev.status} />
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        {rev.status === "proposed" ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                onResolveReview(rev.id, "approve")
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-invert px-3 py-1.5 text-xs font-medium text-invert-fg shadow-2xs transition-opacity hover:opacity-90 disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onResolveReview(rev.id, "reject")}
                              className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-hover hover:text-ink disabled:opacity-50"
                            >
                              <X className="h-3.5 w-3.5" />
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-ink-muted">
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
      </section>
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
      className="inline-flex items-center gap-1 rounded-md border border-hairline bg-subtle px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-ink transition-colors hover:border-strong hover:bg-hover"
    >
      <span>#{orderId}</span>
      <ArrowUpRight className="h-3 w-3 text-ink-muted" />
    </button>
  );
}

export function ChannelBadge({ channel }: { channel: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-subtle/60 px-2 py-0.5 text-xs font-medium text-ink-secondary">
      <span className="h-1.5 w-1.5 rounded-full bg-ink/60" />
      <span>{formatChannelName(channel)}</span>
    </span>
  );
}

export function ReviewStatusBadge({ status }: { status: ReviewStatusType }) {
  if (status === "proposed") {
    return (
      <span className="inline-flex items-center rounded-full bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-600 dark:text-amber-400">
        Pending approval
      </span>
    );
  }
  if (status === "approved") {
    return (
      <span className="inline-flex items-center rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
        Approved
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-zinc-500/10 px-2.5 py-0.5 text-xs font-medium text-ink-muted">
      Rejected
    </span>
  );
}
