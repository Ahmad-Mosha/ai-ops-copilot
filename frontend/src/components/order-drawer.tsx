"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Flag, Sparkles, X } from "lucide-react";
import { opsApi } from "@/lib/api";
import type { ManualReviewRead, OrderForensicsDetail } from "@/lib/types";
import {
  formatDelayReason,
  formatDiscrepancyLabel,
  formatMoney,
  formatOrderStatus,
  formatSignedDelta,
  formatTimestamp,
} from "@/lib/format";
import { ChannelBadge, ReviewStatusBadge } from "@/components/command-center";
import { cn } from "@/lib/utils";

interface OrderDrawerProps {
  orderId: number | null;
  onClose: () => void;
  onAskCopilot: (prompt: string) => void;
  onResolveReview: (reviewId: number, action: "approve" | "reject") => Promise<void>;
  onReviewCreated: (review: ManualReviewRead) => void;
  resolvingReviewId: number | null;
  refreshVersion: number;
}

export function OrderDrawer({
  orderId,
  onClose,
  onAskCopilot,
  onResolveReview,
  onReviewCreated,
  resolvingReviewId,
  refreshVersion,
}: OrderDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pressedOutsideRef = useRef(false);

  const [detail, setDetail] = useState<OrderForensicsDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [manualReason, setManualReason] = useState("");
  const [proposing, setProposing] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (orderId !== null) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [orderId]);

  useEffect(() => {
    if (orderId === null) return;

    let cancelled = false;

    Promise.resolve()
      .then(() => {
        if (!cancelled) {
          setLoading(true);
          setError(null);
        }
        return opsApi.getOrderDetail(orderId);
      })
      .then((data) => {
        if (!cancelled) setDetail(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to load order details"
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [orderId, refreshVersion]);

  const activeDetail =
    orderId !== null && detail?.id === orderId ? detail : null;

  function handleDrawerClose() {
    setDetail(null);
    setError(null);
    setManualReason("");
    onClose();
  }

  function isPointerOutside(
    e: React.PointerEvent<HTMLDialogElement>,
    dialog: HTMLDialogElement
  ): boolean {
    const r = dialog.getBoundingClientRect();
    return (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    );
  }

  async function handleManualPropose(e: React.FormEvent) {
    e.preventDefault();
    if (!activeDetail || manualReason.trim().length < 5) return;
    setProposing(true);
    try {
      const res = await opsApi.proposeReview(
        activeDetail.id,
        manualReason.trim()
      );
      setManualReason("");
      onReviewCreated(res.review);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to propose review");
    } finally {
      setProposing(false);
    }
  }

  const hasProposedReview = activeDetail?.reviews.some(
    (r) => r.status === "proposed"
  );

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="order-inspector-title"
      onClose={handleDrawerClose}
      onPointerDown={(e) => {
        if (dialogRef.current) {
          pressedOutsideRef.current = isPointerOutside(e, dialogRef.current);
        }
      }}
      onPointerUp={(e) => {
        if (
          dialogRef.current &&
          pressedOutsideRef.current &&
          isPointerOutside(e, dialogRef.current)
        ) {
          dialogRef.current.close();
        }
      }}
      className="m-0 ml-auto h-dvh max-h-dvh w-full max-w-xl rounded-l-2xl border-l border-hairline bg-surface p-0 text-ink shadow-2xl"
    >
      <div className="flex h-full flex-col">
        {/* Sheet Header */}
        <div className="flex items-start justify-between border-b border-hairline px-6 py-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1
                id="order-inspector-title"
                className="text-base font-semibold tracking-tight text-ink"
              >
                Order{" "}
                <span className="font-mono tabular-nums">
                  {orderId ? `#${orderId}` : ""}
                </span>
              </h1>
              {activeDetail && <ChannelBadge channel={activeDetail.channel} />}
              {activeDetail && (
                <span className="rounded-full border border-hairline bg-subtle px-2.5 py-0.5 text-xs font-medium text-ink-secondary">
                  {formatOrderStatus(activeDetail.status)}
                </span>
              )}
            </div>
            {activeDetail && (
              <p className="mt-1 text-xs text-ink-muted">
                {activeDetail.customer_name} · {activeDetail.customer_city} ·{" "}
                {formatTimestamp(activeDetail.created_at)}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            {activeDetail && (
              <button
                type="button"
                onClick={() => {
                  const id = activeDetail.id;
                  handleDrawerClose();
                  onAskCopilot(
                    `Run a full operational check on order #${id} (payment reconciliation, SLA status, and whether it should be flagged for manual review).`
                  );
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-hairline bg-subtle px-3 text-xs font-medium text-ink transition-colors hover:bg-hover"
              >
                <Sparkles className="h-3.5 w-3.5 text-ink-muted" />
                <span>Ask Copilot</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleDrawerClose}
              aria-label="Close order inspector"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-hairline bg-surface text-ink-secondary transition-colors hover:bg-hover hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Sheet Body */}
        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          {loading && !activeDetail && (
            <div className="space-y-4">
              <div className="h-24 animate-pulse rounded-xl bg-subtle" />
              <div className="h-32 animate-pulse rounded-xl bg-subtle" />
              <div className="h-28 animate-pulse rounded-xl bg-subtle" />
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-500/20 bg-red-500/10 p-3.5 text-xs text-red-600 dark:text-red-400">
              {error}
            </div>
          )}

          {activeDetail && (
            <>
              {/* 1. Payment & SLA Summary Cards */}
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="rounded-xl border border-hairline bg-subtle/40 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-ink-muted">
                      Payment Reconciliation
                    </span>
                    {activeDetail.discrepancy_type ? (
                      <span className="rounded-full bg-red-500/10 px-2 py-0.5 text-[11px] font-medium text-red-600 dark:text-red-400">
                        {formatDiscrepancyLabel(activeDetail.discrepancy_type)}
                      </span>
                    ) : (
                      <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                        Balanced
                      </span>
                    )}
                  </div>
                  <div className="mt-3 space-y-1.5 text-xs">
                    <div className="flex justify-between text-ink-secondary">
                      <span>Order Total</span>
                      <span className="font-mono tabular-nums">
                        {formatMoney(activeDetail.total_amount)}
                      </span>
                    </div>
                    <div className="flex justify-between text-ink">
                      <span>Captured</span>
                      <span className="font-mono tabular-nums">
                        {formatMoney(activeDetail.captured_amount)}
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-hairline pt-1.5 font-medium">
                      <span>Variance</span>
                      <span
                        className={cn(
                          "font-mono tabular-nums",
                          activeDetail.delta_amount === 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : activeDetail.delta_amount > 0
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-red-600 dark:text-red-400"
                        )}
                      >
                        {activeDetail.delta_amount === 0
                          ? "0.00 SAR"
                          : formatSignedDelta(activeDetail.delta_amount)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-hairline bg-subtle/40 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-ink-muted">
                      Fulfillment & SLA
                    </span>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[11px] font-medium",
                        activeDetail.is_overdue
                          ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                          : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                      )}
                    >
                      {activeDetail.is_overdue
                        ? `+${activeDetail.hours_overdue}h overdue`
                        : "On schedule"}
                    </span>
                  </div>
                  <div className="mt-3 space-y-1.5 text-xs">
                    <div className="flex justify-between text-ink-secondary">
                      <span>SLA Deadline</span>
                      <span>{formatTimestamp(activeDetail.sla_deadline)}</span>
                    </div>
                    <div className="flex justify-between border-t border-hairline pt-1.5 text-ink-secondary">
                      <span>Delay Reason</span>
                      <span className="font-medium text-ink">
                        {formatDelayReason(activeDetail.delay_reason)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. Order Line Items */}
              <section>
                <h2 className="mb-2.5 text-xs font-semibold text-ink">
                  Line Items ({activeDetail.items.length})
                </h2>
                <div className="divide-y divide-hairline overflow-hidden rounded-xl border border-hairline">
                  {activeDetail.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 bg-surface px-4 py-3 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-medium text-ink">
                            {item.sku}
                          </span>
                          {item.current_stock === 0 && (
                            <span className="rounded-full bg-red-500/10 px-2 py-0.5 text-[10px] font-medium text-red-600 dark:text-red-400">
                              Out of stock
                            </span>
                          )}
                          {item.current_stock > 0 &&
                            item.current_stock <= item.reorder_level && (
                              <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400">
                                Low ({item.current_stock} left)
                              </span>
                            )}
                        </div>
                        <div className="mt-0.5 text-ink-secondary">
                          {item.product_name}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <div className="font-medium text-ink">
                          {formatMoney(item.line_total)}
                        </div>
                        <div className="text-[11px] text-ink-muted">
                          {item.quantity} × {formatMoney(item.unit_price, false)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* 3. Payment Attempts */}
              <section>
                <h2 className="mb-2.5 text-xs font-semibold text-ink">
                  Payment Attempts ({activeDetail.payments.length})
                </h2>
                {activeDetail.payments.length === 0 ? (
                  <div className="rounded-xl border border-red-500/20 bg-red-500/10 p-3.5 text-xs text-red-600 dark:text-red-400">
                    No payment records attached — order is active without any gateway transaction.
                  </div>
                ) : (
                  <div className="divide-y divide-hairline overflow-hidden rounded-xl border border-hairline">
                    {activeDetail.payments.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between bg-surface px-4 py-3 text-xs"
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            className={cn(
                              "rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize",
                              p.status === "captured" &&
                                "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
                              p.status === "failed" &&
                                "bg-red-500/10 text-red-600 dark:text-red-400",
                              p.status !== "captured" &&
                                p.status !== "failed" &&
                                "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                            )}
                          >
                            {p.status}
                          </span>
                          <span className="rounded-md border border-hairline bg-subtle px-2 py-0.5 text-[11px] uppercase text-ink-secondary">
                            {p.method}
                          </span>
                          <span className="text-ink-muted">
                            {formatTimestamp(p.created_at)}
                          </span>
                        </div>
                        <span className="font-mono font-medium tabular-nums text-ink">
                          {formatMoney(p.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* 4. Manual Reviews & Operator Sign-Off */}
              <section>
                <h2 className="mb-2.5 text-xs font-semibold text-ink">
                  Manual Review History ({activeDetail.reviews.length})
                </h2>

                {activeDetail.reviews.length > 0 && (
                  <div className="mb-3 space-y-2.5">
                    {activeDetail.reviews.map((rev) => {
                      const busy = resolvingReviewId === rev.id;
                      return (
                        <div
                          key={rev.id}
                          className="rounded-xl border border-hairline bg-subtle/40 p-4 text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-ink-muted">
                              {formatTimestamp(rev.created_at)}
                            </span>
                            <ReviewStatusBadge status={rev.status} />
                          </div>
                          <p className="mt-2 leading-relaxed text-ink">
                            {rev.reason}
                          </p>
                          {rev.status === "proposed" && (
                            <div className="mt-3 flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  onResolveReview(rev.id, "approve")
                                }
                                className="inline-flex items-center gap-1.5 rounded-lg bg-invert px-3 py-1.5 text-xs font-medium text-invert-fg shadow-2xs hover:opacity-90 disabled:opacity-50"
                              >
                                <Check className="h-3.5 w-3.5" />
                                Approve Review
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  onResolveReview(rev.id, "reject")
                                }
                                className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary hover:bg-hover hover:text-ink disabled:opacity-50"
                              >
                                <X className="h-3.5 w-3.5" />
                                Reject
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {!hasProposedReview && (
                  <form
                    onSubmit={handleManualPropose}
                    className="rounded-xl border border-hairline bg-subtle/40 p-4"
                  >
                    <label
                      htmlFor="manual-review-reason"
                      className="flex items-center gap-1.5 text-xs font-medium text-ink"
                    >
                      <Flag className="h-3.5 w-3.5 text-ink-muted" />
                      Flag for Manual Review
                    </label>
                    <div className="mt-2.5 flex gap-2">
                      <input
                        id="manual-review-reason"
                        type="text"
                        required
                        minLength={5}
                        maxLength={500}
                        value={manualReason}
                        onChange={(e) => setManualReason(e.target.value)}
                        placeholder="Describe payment discrepancy or SLA risk..."
                        className="h-9 flex-1 rounded-lg border border-hairline bg-surface px-3 text-xs text-ink placeholder:text-ink-muted focus:border-focus focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={proposing || manualReason.trim().length < 5}
                        className="h-9 rounded-lg bg-invert px-4 text-xs font-medium text-invert-fg transition-opacity hover:opacity-90 disabled:opacity-40"
                      >
                        {proposing ? "Saving..." : "Propose"}
                      </button>
                    </div>
                  </form>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}
