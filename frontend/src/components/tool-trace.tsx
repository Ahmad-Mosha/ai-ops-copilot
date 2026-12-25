"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Code2, Database } from "lucide-react";
import type { ToolTraceStep } from "@/lib/types";
import { formatToolLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

interface ToolTraceProps {
  traces: ToolTraceStep[];
  totalLatencyMs: number;
  stepsTaken: number;
}

export function ToolTrace({
  traces,
  totalLatencyMs,
  stepsTaken,
}: ToolTraceProps) {
  const [expanded, setExpanded] = useState(false);
  const [openPayloadIndex, setOpenPayloadIndex] = useState<number | null>(null);

  if (traces.length === 0) return null;

  const sqlLatencyMs = traces.reduce((acc, t) => acc + t.latency_ms, 0);
  const totalRows = traces.reduce((acc, t) => acc + t.rows_returned, 0);
  const hasErrors = traces.some((t) => t.is_error);

  return (
    <div
      dir="ltr"
      className="mt-3 overflow-hidden rounded-xl border border-hairline bg-subtle/50 text-left"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-xs transition-colors hover:bg-hover/60"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              "h-2 w-2 rounded-full",
              hasErrors ? "bg-amber-500" : "bg-emerald-500"
            )}
          />
          <Database className="h-3.5 w-3.5 text-ink-muted" />
          <span className="font-medium text-ink">
            {traces.length} SQL {traces.length === 1 ? "query" : "queries"}
          </span>
          <span className="text-ink-muted">·</span>
          <span className="tabular-nums text-ink-secondary">
            {sqlLatencyMs} ms DB
          </span>
          <span className="text-ink-muted">·</span>
          <span className="tabular-nums text-ink-secondary">
            {totalRows} {totalRows === 1 ? "row" : "rows"}
          </span>
        </div>

        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform duration-200",
            expanded && "rotate-180"
          )}
        />
      </button>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="overflow-hidden border-t border-hairline bg-surface/60"
          >
            <div className="divide-y divide-hairline">
              {traces.map((trace, idx) => {
                const argsEntries = Object.entries(trace.arguments);
                const payloadOpen = openPayloadIndex === idx;

                return (
                  <div key={`${trace.tool_name}-${idx}`} className="p-3">
                    <div className="flex items-start justify-between gap-2 text-xs">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-subtle px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">
                            Step {trace.step}
                          </span>
                          <span className="font-medium text-ink">
                            {formatToolLabel(trace.tool_name)}
                          </span>
                          {trace.is_error && (
                            <span className="rounded-full bg-red-500/10 px-2 py-0.5 text-[10px] font-medium text-red-600 dark:text-red-400">
                              Error
                            </span>
                          )}
                        </div>
                        <div className="mt-1 truncate text-[11px] text-ink-muted">
                          {trace.tool_name}
                          {argsEntries.length > 0
                            ? ` (${argsEntries
                                .map(([k, v]) => `${k}: ${String(v)}`)
                                .join(", ")})`
                            : " (all records)"}
                        </div>
                        {trace.error_message && (
                          <div className="mt-1 text-[11px] text-red-600 dark:text-red-400">
                            {trace.error_message}
                          </div>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5 text-[11px] tabular-nums">
                        <span className="text-ink-muted">
                          {trace.latency_ms} ms
                        </span>
                        <span className="rounded-md border border-hairline bg-subtle px-1.5 py-0.5 text-ink-secondary">
                          {trace.rows_returned}{" "}
                          {trace.rows_returned === 1 ? "row" : "rows"}
                        </span>
                        {trace.result_preview !== undefined && (
                          <button
                            type="button"
                            onClick={() =>
                              setOpenPayloadIndex(payloadOpen ? null : idx)
                            }
                            title="Inspect SQL result payload"
                            className={cn(
                              "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium transition-colors",
                              payloadOpen
                                ? "border-strong bg-invert text-invert-fg"
                                : "border-hairline bg-surface text-ink-muted hover:text-ink"
                            )}
                          >
                            <Code2 className="h-2.5 w-2.5" />
                            <span>Data</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {payloadOpen && trace.result_preview !== undefined && (
                      <pre className="mt-2.5 max-h-44 overflow-auto rounded-lg border border-hairline bg-subtle p-2.5 font-mono text-[10px] leading-relaxed text-ink-secondary">
                        {JSON.stringify(trace.result_preview, null, 2)}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="border-t border-hairline px-3 py-1.5 text-[11px] text-ink-muted tabular-nums">
              Completed in {stepsTaken} {stepsTaken === 1 ? "step" : "steps"} ·{" "}
              {(totalLatencyMs / 1000).toFixed(1)}s end-to-end
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
