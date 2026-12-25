"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, RotateCcw, Sparkles, X } from "lucide-react";
import type { CopilotAskResponse, ManualReviewRead } from "@/lib/types";
import { containsArabic } from "@/lib/format";
import { RichAnswer } from "@/components/rich-answer";
import { ToolTrace } from "@/components/tool-trace";
import { ReviewActionCard } from "@/components/review-action-card";

export interface ChatTurn {
  id: string;
  question: string;
  response?: CopilotAskResponse;
  error?: string;
  pending?: boolean;
}

export const STARTER_PROMPTS: Array<{
  label: string;
  tag: string;
  prompt: string;
}> = [
  {
    tag: "Daily Summary",
    label: "Summarize today's operational issues",
    prompt:
      "Summarize today's operational health across all channels, including revenue, discrepancies, SLA delays, and low-stock risks.",
  },
  {
    tag: "Payments",
    label: "Which orders have payment discrepancies?",
    prompt:
      "Which orders have payment discrepancies right now? Group them by duplicate charges, underpaid, and unpaid.",
  },
  {
    tag: "SLA & Stock",
    label: "Top reasons for delayed orders & stockout SKUs",
    prompt:
      "What are the top reasons for delayed orders right now, and which out-of-stock SKUs are impacting delayed Noon orders?",
  },
  {
    tag: "Review Action",
    label: "Flag the biggest duplicate charge for review",
    prompt:
      "Find the highest-value unreviewed duplicate card charge order and propose a manual review for it with exact figures.",
  },
  {
    tag: "العربية",
    label: "ملخص مشاكل المدفوعات والتأخير على نون",
    prompt:
      "ما هي مشاكل المدفوعات والطلبات المتأخرة على قناة نون اليوم؟",
  },
];

interface CopilotPanelProps {
  turns: ChatTurn[];
  isAsking: boolean;
  onSendPrompt: (prompt: string) => void;
  onResetThread: () => void;
  onInspectOrder: (orderId: number) => void;
  liveReviewsById: Map<number, ManualReviewRead>;
  onResolveReview: (reviewId: number, action: "approve" | "reject") => Promise<void>;
  resolvingReviewId: number | null;
  onCloseMobile?: () => void;
}

export function CopilotPanel({
  turns,
  isAsking,
  onSendPrompt,
  onResetThread,
  onInspectOrder,
  liveReviewsById,
  onResolveReview,
  resolvingReviewId,
  onCloseMobile,
}: CopilotPanelProps) {
  const [draft, setDraft] = useState("");
  const [elapsedSec, setElapsedSec] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [turns, isAsking]);

  useEffect(() => {
    if (!isAsking) return;
    const interval = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => {
      window.clearInterval(interval);
      setElapsedSec(0);
    };
  }, [isAsking]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || isAsking) return;
    setDraft("");
    onSendPrompt(trimmed);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      const trimmed = draft.trim();
      if (!trimmed || isAsking) return;
      setDraft("");
      onSendPrompt(trimmed);
    }
  }

  const draftIsRtl = containsArabic(draft);

  return (
    <aside
      aria-label="AI Operations Copilot"
      className="card-elevated flex h-full w-full flex-col overflow-hidden rounded-2xl"
    >
      {/* Copilot Header */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-hairline px-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-invert text-invert-fg">
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          <div>
            <div className="text-sm font-semibold tracking-tight text-ink">
              AI Copilot
            </div>
            <div className="text-[11px] text-ink-muted">
              Grounded in live SQL tools
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {turns.length > 0 && (
            <button
              type="button"
              onClick={onResetThread}
              disabled={isAsking}
              title="Start new conversation"
              className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-subtle/60 px-2.5 py-1 text-xs font-medium text-ink-secondary transition-colors hover:bg-hover hover:text-ink disabled:opacity-40"
            >
              <RotateCcw className="h-3 w-3" />
              <span>New chat</span>
            </button>
          )}
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close Copilot panel"
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-hairline text-ink-secondary hover:bg-hover lg:hidden"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Conversation Stream */}
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4"
      >
        {turns.length === 0 ? (
          <div className="flex h-full flex-col justify-between gap-5">
            <div className="rounded-xl border border-hairline bg-subtle/40 p-4">
              <div className="text-sm font-medium text-ink">
                Ask anything about live operations
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                Query orders, payment variances, SLA delays, and low-stock SKUs
                in <strong className="font-medium text-ink">English</strong> or{" "}
                <strong className="font-medium text-ink">العربية</strong>. Every
                figure comes from parameterized PostgreSQL queries, and review
                proposals require your approval.
              </p>
            </div>

            <div className="space-y-2">
              <div className="px-0.5 text-xs font-medium text-ink-muted">
                Suggested prompts
              </div>
              <div className="space-y-2">
                {STARTER_PROMPTS.map((item) => {
                  const rtl = containsArabic(item.label);
                  return (
                    <button
                      key={item.label}
                      type="button"
                      disabled={isAsking}
                      onClick={() => onSendPrompt(item.prompt)}
                      className="group flex w-full items-center justify-between gap-3 rounded-xl border border-hairline bg-subtle/35 px-3.5 py-2.5 text-left transition-all hover:border-strong hover:bg-hover/60 disabled:opacity-50"
                    >
                      <span
                        dir={rtl ? "rtl" : "ltr"}
                        className="text-xs font-medium text-ink"
                      >
                        {item.label}
                      </span>
                      <span className="shrink-0 rounded-full border border-hairline bg-surface px-2 py-0.5 text-[10px] font-medium text-ink-muted">
                        {item.tag}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          turns.map((turn) => {
            const qRtl = containsArabic(turn.question);
            return (
              <div key={turn.id} className="space-y-3">
                {/* User Message */}
                <div className="flex justify-end">
                  <div
                    dir={qRtl ? "rtl" : "ltr"}
                    className="max-w-[86%] rounded-2xl rounded-br-sm bg-invert px-3.5 py-2.5 text-[13px] leading-relaxed text-invert-fg shadow-2xs"
                  >
                    {turn.question}
                  </div>
                </div>

                {/* Loading State */}
                {turn.pending && (
                  <div className="rounded-2xl border border-hairline bg-subtle/40 p-4">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 font-medium text-ink">
                        <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                        <span>Running SQL queries...</span>
                      </div>
                      <span className="font-mono tabular-nums text-ink-muted">
                        {elapsedSec}s
                      </span>
                    </div>
                    <div className="mt-3 space-y-2">
                      <div className="h-2.5 w-4/5 animate-pulse rounded-full bg-subtle" />
                      <div className="h-2.5 w-3/5 animate-pulse rounded-full bg-subtle" />
                    </div>
                  </div>
                )}

                {turn.error && (
                  <div className="rounded-2xl border border-red-500/20 bg-red-500/10 p-3.5 text-xs text-red-600 dark:text-red-400">
                    {turn.error}
                  </div>
                )}

                {turn.response && (
                  <div className="rounded-2xl rounded-bl-sm border border-hairline bg-subtle/25 p-4">
                    <RichAnswer
                      content={turn.response.answer}
                      onInspectOrder={onInspectOrder}
                    />

                    {/* Human-in-the-Loop Approval Cards */}
                    {turn.response.proposed_reviews.map((proposed) => {
                      const synced =
                        liveReviewsById.get(proposed.id) ?? proposed;
                      return (
                        <ReviewActionCard
                          key={synced.id}
                          review={synced}
                          onInspectOrder={onInspectOrder}
                          onResolve={onResolveReview}
                          isResolving={resolvingReviewId === synced.id}
                        />
                      );
                    })}

                    {/* Collapsible SQL Query Trace */}
                    <ToolTrace
                      traces={turn.response.tool_traces}
                      totalLatencyMs={turn.response.total_latency_ms}
                      stepsTaken={turn.response.steps_taken}
                    />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Quick Prompt Pills when Conversation Active */}
      {turns.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto border-t border-hairline px-3.5 py-2">
          {STARTER_PROMPTS.map((item) => (
            <button
              key={item.tag}
              type="button"
              disabled={isAsking}
              onClick={() => onSendPrompt(item.prompt)}
              className="shrink-0 rounded-full border border-hairline bg-subtle/60 px-2.5 py-1 text-[11px] font-medium text-ink-secondary transition-colors hover:border-strong hover:text-ink disabled:opacity-40"
            >
              {item.tag}
            </button>
          ))}
        </div>
      )}

      {/* Rounded Floating Composer */}
      <form
        onSubmit={handleSubmit}
        className="shrink-0 border-t border-hairline p-3"
      >
        <div className="flex items-end gap-2 rounded-xl border border-hairline bg-subtle/50 p-2.5 transition-colors focus-within:border-strong focus-within:bg-surface">
          <textarea
            rows={2}
            value={draft}
            dir={draftIsRtl ? "rtl" : "ltr"}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isAsking}
            placeholder="Ask about orders, payments, delays, or اسأل بالعربية..."
            aria-label="Ask AI Operations Copilot"
            className="max-h-28 flex-1 resize-none bg-transparent text-[13px] leading-relaxed text-ink placeholder:text-ink-muted focus:outline-none disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={isAsking || draft.trim().length < 2}
            aria-label="Send message"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-invert text-invert-fg shadow-2xs transition-opacity hover:opacity-90 disabled:opacity-30"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        </div>
      </form>
    </aside>
  );
}
