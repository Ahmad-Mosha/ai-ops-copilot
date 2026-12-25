"use client";

import { ArrowUpRight, Check, ShieldAlert, X } from "lucide-react";
import type { ManualReviewRead } from "@/lib/types";
import { formatMoney, formatTimestamp } from "@/lib/format";
import { ChannelBadge, ReviewStatusBadge } from "@/components/command-center";

interface ReviewActionCardProps {
  review: ManualReviewRead;
  onInspectOrder: (orderId: number) => void;
  onResolve: (reviewId: number, action: "approve" | "reject") => Promise<void>;
  isResolving: boolean;
}

export function ReviewActionCard({
  review,
  onInspectOrder,
  onResolve,
  isResolving,
}: ReviewActionCardProps) {
  return (
    <div
      dir="ltr"
      className="mt-3 border border-strong bg-canvas p-3 text-left transition-colors"
    >
      <div className="flex items-center justify-between gap-2 border-b border-hairline pb-2">
        <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-ink-secondary">
          <ShieldAlert className="h-3.5 w-3.5 text-warning" />
          <span>Human-in-the-Loop Proposal · REV-{review.id}</span>
        </div>
        <ReviewStatusBadge status={review.status} />
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onInspectOrder(review.order_id)}
            className="inline-flex items-center gap-1 border border-hairline bg-subtle px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-ink transition-colors hover:border-ink hover:bg-invert hover:text-invert-fg"
          >
            <span>#{review.order_id}</span>
            <ArrowUpRight className="h-3 w-3" />
          </button>
          {review.order_channel && (
            <ChannelBadge channel={review.order_channel} />
          )}
          {review.customer_name && (
            <span className="text-xs text-ink-secondary">
              {review.customer_name}
            </span>
          )}
        </div>

        {review.order_total != null && (
          <span className="font-mono text-xs font-medium tabular-nums text-ink">
            {formatMoney(review.order_total)}
          </span>
        )}
      </div>

      <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
        {review.reason}
      </p>

      {review.status === "proposed" ? (
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            disabled={isResolving}
            onClick={() => onResolve(review.id, "approve")}
            className="inline-flex flex-1 items-center justify-center gap-1.5 border border-ink bg-invert px-3 py-1.5 text-xs font-mono font-medium text-invert-fg transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" />
            <span>{isResolving ? "Updating..." : "Approve Review"}</span>
          </button>
          <button
            type="button"
            disabled={isResolving}
            onClick={() => onResolve(review.id, "reject")}
            className="inline-flex flex-1 items-center justify-center gap-1.5 border border-hairline bg-surface px-3 py-1.5 text-xs font-mono text-ink-secondary transition-colors hover:border-strong hover:text-ink disabled:opacity-50"
          >
            <X className="h-3.5 w-3.5" />
            <span>Reject</span>
          </button>
        </div>
      ) : (
        <div className="mt-2.5 border-t border-hairline pt-2 font-mono text-[10px] text-ink-muted">
          Decision recorded
          {review.resolved_at ? ` · ${formatTimestamp(review.resolved_at)}` : ""}
        </div>
      )}
    </div>
  );
}
