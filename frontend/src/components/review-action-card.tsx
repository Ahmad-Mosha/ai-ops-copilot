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
      className="mt-3 rounded-xl border border-hairline bg-subtle/40 p-3.5 text-left"
    >
      <div className="flex items-center justify-between gap-2 border-b border-hairline pb-2.5">
        <div className="flex items-center gap-1.5 text-xs font-medium text-ink">
          <ShieldAlert className="h-3.5 w-3.5 text-amber-500" />
          <span>Review Approval Request</span>
        </div>
        <ReviewStatusBadge status={review.status} />
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onInspectOrder(review.order_id)}
            className="inline-flex items-center gap-1 rounded-md border border-hairline bg-surface px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-ink transition-colors hover:border-strong hover:bg-hover"
          >
            <span>#{review.order_id}</span>
            <ArrowUpRight className="h-3 w-3 text-ink-muted" />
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
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-invert px-3 py-1.5 text-xs font-medium text-invert-fg shadow-2xs transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" />
            <span>{isResolving ? "Saving..." : "Approve"}</span>
          </button>
          <button
            type="button"
            disabled={isResolving}
            onClick={() => onResolve(review.id, "reject")}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-hover hover:text-ink disabled:opacity-50"
          >
            <X className="h-3.5 w-3.5" />
            <span>Reject</span>
          </button>
        </div>
      ) : (
        <div className="mt-2.5 border-t border-hairline pt-2 text-[11px] text-ink-muted">
          Decision recorded
          {review.resolved_at ? ` · ${formatTimestamp(review.resolved_at)}` : ""}
        </div>
      )}
    </div>
  );
}
