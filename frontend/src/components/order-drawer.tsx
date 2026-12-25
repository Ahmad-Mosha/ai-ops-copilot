"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Flag, Sparkles, X } from "lucide-react";
import { opsApi } from "@/lib/api";
import type { ManualReviewRead, OrderForensicsDetail } from "@/lib/types";
import {
  formatDelayReason,
  formatDiscrepancyLabel,
  formatMoney,
  formatSignedDelta,
  formatTimestamp,
} from "@/lib/format";
import { ChannelBadge, ReviewStatusBadge } from "@/components/command-center";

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

  // Sync native <dialog> showModal() / close() lifecycle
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
            err instanceof Error ? err.message : "Failed to load order forensics"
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
      const res = await opsApi.proposeReview(activeDetail.id, manualReason.trim());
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
      aria-labelledby="order-forensics-title"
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
      className="m-0 ml-auto h-dvh max-h-dvh w-full max-w-xl border-l border-hairline bg-surface p-0 text-ink shadow-2xl"
    >
      <div className="flex h-full flex-col">
        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-hairline px-5 py-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1
                id="order-forensics-title"
                className="text-base font-semibold font-mono tabular-nums text-ink"
              >
                {orderId ? `ORDER #${orderId}` : "ORDER FORENSICS"}
              </h1>
              {activeDetail && <ChannelBadge channel={activeDetail.channel} />}
              {activeDetail && (
                <span className="border border-hairline bg-subtle px-2 py-0.5 text-[10px] font-mono uppercase text-ink-secondary">
                  {activeDetail.status}
                </span>
              )}
            </div>
            {activeDetail && (
              <p className="mt-1 text-xs text-ink-secondary">
                {activeDetail.customer_name} · {activeDetail.customer_city} ·{" "}
                <span className="font-mono text-ink-muted">
                  {formatTimestamp(activeDetail.created_at)}
                </span>
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            {activeDetail && (
              <button
                type="button"
                onClick={() => {
                  handleDrawerClose();
                  onAskCopilot(
                    `Run a full operational check on order #${activeDetail.id} (payment reconciliation, SLA status, and whether it should be flagged for manual review).`
                  );
                }}
                className="flex items-center gap-1.5 border border-hairline bg-subtle px-2.5 py-1.5 text-[11px] font-mono text-ink transition-colors hover:border-ink"
              >
                <Sparkles className="h-3 w-3" />
                <span>Ask AI</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleDrawerClose}
              aria-label="Close order forensics drawer"
              className="flex h-8 w-8 items-center justify-center border border-hairline bg-surface text-ink-secondary hover:border-strong hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {loading && !activeDetail && (
            <div className="space-y-3">
              <div className="h-20 animate-pulse bg-subtle" />
              <div className="h-32 animate-pulse bg-subtle" />
              <div className="h-28 animate-pulse bg-subtle" />
            </div>
          )}

          {error && (
            <div className="border border-critical-border bg-critical-bg p-3 text-xs font-mono text-critical">
              {error}
            </div>
          )}

          {detail && (
            <>
              {/* 1. Financial & SLA Forensics Summary Grid */}
              <div className="grid grid-cols-2 gap-3">
                <div className="border border-hairline bg-canvas p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-ink-muted">
                      Payment Reconciliation
                    </span>
                    {detail.discrepancy_type ? (
                      <span className="h-1.5 w-1.5 rounded-full bg-critical" />
                    ) : (
                      <span className="h-1.5 w-1.5 rounded-full bg-ok" />
                    )}
                  </div>
                  <div className="mt-2 space-y-1 font-mono text-xs tabular-nums">
                    <div className="flex justify-between text-ink-secondary">
                      <span>Order Total</span>
                      <span>{formatMoney(detail.total_amount)}</span>
                    </div>
                    <div className="flex justify-between text-ink">
                      <span>Captured</span>
                      <span>{formatMoney(detail.captured_amount)}</span>
                    </div>
                    <div className="flex justify-between border-t border-hairline pt-1 font-semibold">
                      <span>Net Delta</span>
                      <span
                        className={
                          detail.delta_amount === 0
                            ? "text-ok"
                            : detail.delta_amount > 0
                              ? "text-warning"
                              : "text-critical"
                        }
                      >
                        {detail.delta_amount === 0
                          ? "0.00 SAR (MATCH)"
                          : formatSignedDelta(detail.delta_amount)}
                      </span>
                    </div>
                  </div>
                  {detail.discrepancy_type && (
                    <div className="mt-2 border border-critical-border bg-critical-bg px-2 py-1 text-[10px] font-mono text-critical">
                      {formatDiscrepancyLabel(detail.discrepancy_type)}
                    </div>
                  )}
                </div>

                <div className="border border-hairline bg-canvas p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-ink-muted">
                      Fulfillment & SLA
                    </span>
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        detail.is_overdue ? "bg-warning" : "bg-ok"
                      }`}
                    />
                  </div>
                  <div className="mt-2 space-y-1 font-mono text-xs tabular-nums">
                    <div className="flex justify-between text-ink-secondary">
                      <span>SLA Target</span>
                      <span>{formatTimestamp(detail.sla_deadline)}</span>
                    </div>
                    <div className="flex justify-between text-ink">
                      <span>SLA State</span>
                      <span
                        className={
                          detail.is_overdue ? "text-warning font-semibold" : "text-ok"
                        }
                      >
                        {detail.is_overdue
                          ? `+${detail.hours_overdue}h OVERDUE`
                          : "WITHIN SLA"}
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-hairline pt-1 text-ink-secondary">
                      <span>Delay Reason</span>
                      <span className="uppercase text-ink">
                        {formatDelayReason(detail.delay_reason)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. Line Items Ledger */}
              <section>
                <h2 className="mb-2 text-[11px] font-mono uppercase tracking-wider text-ink-muted">
                  Order Line Items ({detail.items.length})
                </h2>
                <div className="divide-y divide-hairline border border-hairline bg-canvas">
                  {detail.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-medium text-ink">
                            {item.sku}
                          </span>
                          {item.current_stock === 0 && (
                            <span className="border border-critical-border bg-critical-bg px-1.5 py-0.2 text-[10px] font-mono text-critical">
                              0 IN STOCK
                            </span>
                          )}
                          {item.current_stock > 0 &&
                            item.current_stock <= item.reorder_level && (
                              <span className="border border-warning-border bg-warning-bg px-1.5 py-0.2 text-[10px] font-mono text-warning">
                                LOW ({item.current_stock})
                              </span>
                            )}
                        </div>
                        <div className="mt-0.5 text-ink-secondary">
                          {item.product_name}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-ink">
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

              {/* 3. 1-to-Many Payment Attempts Ledger */}
              <section>
                <h2 className="mb-2 text-[11px] font-mono uppercase tracking-wider text-ink-muted">
                  Payment Ledger ({detail.payments.length} Records)
                </h2>
                {detail.payments.length === 0 ? (
                  <div className="border border-critical-border bg-critical-bg p-3 text-xs font-mono text-critical">
                    ZERO PAYMENT RECORDS ATTACHED — Order is active without any gateway transaction.
                  </div>
                ) : (
                  <div className="divide-y divide-hairline border border-hairline bg-canvas">
                    {detail.payments.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between px-3.5 py-2.5 text-xs font-mono tabular-nums"
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              p.status === "captured"
                                ? "bg-ok"
                                : p.status === "failed"
                                  ? "bg-critical"
                                  : "bg-warning"
                            }`}
                          />
                          <span className="uppercase text-ink font-medium">
                            {p.status}
                          </span>
                          <span className="border border-hairline bg-surface px-1.5 py-0.2 text-[10px] uppercase text-ink-secondary">
                            {p.method}
                          </span>
                          <span className="text-[11px] text-ink-muted">
                            {formatTimestamp(p.created_at)}
                          </span>
                        </div>
                        <span className="font-medium text-ink">
                          {formatMoney(p.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* 4. Manual Review History & Operator Sign-Off */}
              <section>
                <h2 className="mb-2 text-[11px] font-mono uppercase tracking-wider text-ink-muted">
                  Human-in-the-Loop Reviews ({detail.reviews.length})
                </h2>

                {detail.reviews.length > 0 && (
                  <div className="mb-3 space-y-2">
                    {detail.reviews.map((rev) => {
                      const busy = resolvingReviewId === rev.id;
                      return (
                        <div
                          key={rev.id}
                          className="border border-hairline bg-canvas p-3.5 text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[11px] text-ink-muted">
                              REV-{rev.id} · {formatTimestamp(rev.created_at)}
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
                                onClick={() => onResolveReview(rev.id, "approve")}
                                className="inline-flex items-center gap-1.5 border border-ink bg-invert px-3 py-1.5 text-[11px] font-mono font-medium text-invert-fg hover:opacity-90 disabled:opacity-50"
                              >
                                <Check className="h-3.5 w-3.5" />
                                Approve Review
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => onResolveReview(rev.id, "reject")}
                                className="inline-flex items-center gap-1.5 border border-hairline bg-surface px-3 py-1.5 text-[11px] font-mono text-ink-secondary hover:border-strong hover:text-ink disabled:opacity-50"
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
                    className="border border-hairline bg-canvas p-3.5"
                  >
                    <label
                      htmlFor="manual-review-reason"
                      className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-ink-muted"
                    >
                      <Flag className="h-3 w-3" />
                      Propose New Manual Review
                    </label>
                    <div className="mt-2 flex gap-2">
                      <input
                        id="manual-review-reason"
                        type="text"
                        required
                        minLength={5}
                        maxLength={500}
                        value={manualReason}
                        onChange={(e) => setManualReason(e.target.value)}
                        placeholder="State discrepancy or SLA reason (min 5 chars)..."
                        className="h-8 flex-1 border border-hairline bg-surface px-2.5 text-xs text-ink placeholder:text-ink-muted focus:border-focus focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={proposing || manualReason.trim().length < 5}
                        className="h-8 border border-ink bg-invert px-3 text-xs font-mono font-medium text-invert-fg transition-opacity hover:opacity-90 disabled:opacity-40"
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
