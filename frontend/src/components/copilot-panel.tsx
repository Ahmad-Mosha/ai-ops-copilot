"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  RotateCcw,
  Sparkles,
  Terminal,
  X,
} from "lucide-react";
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
    tag: "OVERVIEW",
    label: "Summarize today's operational issues",
    prompt:
      "Summarize today's operational health across all channels, including revenue, discrepancies, SLA delays, and low-stock risks.",
  },
  {
    tag: "PAYMENTS",
    label: "Which orders have payment discrepancies?",
    prompt:
      "Which orders have payment discrepancies right now? Group them by duplicate charges, underpaid, and unpaid.",
  },
  {
    tag: "SLA + STOCK",
    label: "Top reasons for delayed orders & stockout SKUs",
    prompt:
      "What are the top reasons for delayed orders right now, and which out-of-stock SKUs are impacting delayed Noon orders?",
  },
  {
    tag: "HITL ACTION",
    label: "Flag the biggest duplicate charge for review",
    prompt:
      "Find the highest-value unreviewed duplicate card charge order and propose a manual review for it with exact figures.",
  },
  {
    tag: "عربي",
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
      className="flex h-full w-full flex-col border-l border-hairline bg-surface"
    >
      {/* Copilot Header */}
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-hairline px-4">
        <div className="flex items-center gap-2">
          <Terminal className="h-3.5 w-3.5 text-ink" />
          <span className="text-xs font-semibold tracking-tight text-ink">
            AI OPS COPILOT
          </span>
          <span className="border border-hairline bg-subtle px-1.5 py-0.2 text-[10px] font-mono text-ink-muted">
            SQL-GROUNDED
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {turns.length > 0 && (
            <button
              type="button"
              onClick={onResetThread}
              disabled={isAsking}
              title="Start fresh conversation thread"
              className="flex items-center gap-1 border border-hairline bg-canvas px-2 py-1 text-[10px] font-mono text-ink-secondary transition-colors hover:border-strong hover:text-ink disabled:opacity-40"
            >
              <RotateCcw className="h-3 w-3" />
              <span>New</span>
            </button>
          )}
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close Copilot panel"
              className="flex h-7 w-7 items-center justify-center border border-hairline bg-canvas text-ink-secondary lg:hidden"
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
          <div className="flex h-full flex-col justify-between gap-4">
            <div className="border border-hairline bg-canvas p-4">
              <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-ink-muted">
                <Sparkles className="h-3.5 w-3.5 text-ink" />
                <span>Deterministic Operations Intelligence</span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
                Ask operational questions in <strong className="text-ink">English</strong> or{" "}
                <strong className="text-ink">العربية</strong>. The Copilot never touches
                PostgreSQL directly and never estimates numbers — every answer executes
                read-only parameterized SQL tools and surfaces full millisecond traces.
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5 font-mono text-[10px] text-ink-muted">
                <span className="border border-hairline bg-surface px-1.5 py-0.5">
                  READ-ONLY TX · 3000ms
                </span>
                <span className="border border-hairline bg-surface px-1.5 py-0.5">
                  MAX 5 HOPS
                </span>
                <span className="border border-hairline bg-surface px-1.5 py-0.5">
                  HITL APPROVALS
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-mono uppercase tracking-wider text-ink-muted">
                One-Click Operational Runbooks
              </div>
              <div className="space-y-1.5">
                {STARTER_PROMPTS.map((item) => {
                  const rtl = containsArabic(item.label);
                  return (
                    <button
                      key={item.label}
                      type="button"
                      disabled={isAsking}
                      onClick={() => onSendPrompt(item.prompt)}
                      className="group flex w-full items-center justify-between gap-2.5 border border-hairline bg-canvas px-3 py-2.5 text-left transition-colors hover:border-ink hover:bg-hover disabled:opacity-50"
                    >
                      <span
                        dir={rtl ? "rtl" : "ltr"}
                        className="text-xs font-medium text-ink"
                      >
                        {item.label}
                      </span>
                      <span className="shrink-0 border border-hairline bg-surface px-1.5 py-0.5 text-[10px] font-mono text-ink-muted group-hover:border-strong group-hover:text-ink">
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
              <div key={turn.id} className="space-y-2.5">
                {/* Operator Question Bubble */}
                <div className="flex justify-end">
                  <div
                    dir={qRtl ? "rtl" : "ltr"}
                    className="max-w-[88%] border border-ink bg-invert px-3.5 py-2.5 text-xs leading-relaxed text-invert-fg"
                  >
                    {turn.question}
                  </div>
                </div>

                {/* Copilot Response Card */}
                {turn.pending && (
                  <div className="border border-hairline bg-canvas p-3.5">
                    <div className="flex items-center justify-between font-mono text-[11px]">
                      <div className="flex items-center gap-2 text-ink">
                        <span className="h-1.5 w-1.5 animate-ping rounded-full bg-ink" />
                        <span>Executing parameterized SQL tools...</span>
                      </div>
                      <span className="tabular-nums text-ink-muted">
                        {elapsedSec}s
                      </span>
                    </div>
                    <div className="mt-2.5 space-y-1.5">
                      <div className="h-2.5 w-4/5 animate-pulse bg-subtle" />
                      <div className="h-2.5 w-3/5 animate-pulse bg-subtle" />
                    </div>
                  </div>
                )}

                {turn.error && (
                  <div className="border border-critical-border bg-critical-bg p-3 text-xs font-mono text-critical">
                    {turn.error}
                  </div>
                )}

                {turn.response && (
                  <div className="border border-hairline bg-surface p-3.5">
                    <RichAnswer
                      content={turn.response.answer}
                      onInspectOrder={onInspectOrder}
                    />

                    {/* Interactive Human-in-the-Loop Approval Cards */}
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

                    {/* Animated Collapsible SQL Tool-Execution Timeline */}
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

      {/* Quick Prompt Strip when Thread Active */}
      {turns.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto border-t border-hairline bg-canvas px-3 py-2">
          {STARTER_PROMPTS.map((item) => (
            <button
              key={item.tag}
              type="button"
              disabled={isAsking}
              onClick={() => onSendPrompt(item.prompt)}
              className="shrink-0 border border-hairline bg-surface px-2 py-1 text-[10px] font-mono text-ink-secondary transition-colors hover:border-ink hover:text-ink disabled:opacity-40"
            >
              {item.tag}
            </button>
          ))}
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="shrink-0 border-t border-hairline bg-surface p-3"
      >
        <div className="flex items-end gap-2 border border-hairline bg-canvas p-2 focus-within:border-focus">
          <textarea
            rows={2}
            value={draft}
            dir={draftIsRtl ? "rtl" : "ltr"}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isAsking}
            placeholder="Ask about orders, discrepancies, SLA delays, or عربي..."
            aria-label="Ask AI Operations Copilot"
            className="max-h-28 flex-1 resize-none bg-transparent text-xs leading-relaxed text-ink placeholder:text-ink-muted focus:outline-none disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={isAsking || draft.trim().length < 2}
            aria-label="Send operational question"
            className="flex h-8 w-8 shrink-0 items-center justify-center border border-ink bg-invert text-invert-fg transition-opacity hover:opacity-90 disabled:opacity-30"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        </div>
      </form>
    </aside>
  );
}
