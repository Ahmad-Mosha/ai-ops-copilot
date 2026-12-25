"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Code2, Database } from "lucide-react";
import type { ToolTraceStep } from "@/lib/types";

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
    <div dir="ltr" className="mt-2.5 border border-hairline bg-canvas text-left">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] font-mono transition-colors hover:bg-hover"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              hasErrors ? "bg-warning" : "bg-ok"
            }`}
          />
          <Database className="h-3 w-3 text-ink-muted" />
          <span className="font-medium text-ink">
            {traces.length} SQL {traces.length === 1 ? "tool" : "tools"}
          </span>
          <span className="text-ink-muted">·</span>
          <span className="tabular-nums text-ink-secondary">
            {sqlLatencyMs}ms DB
          </span>
          <span className="text-ink-muted">·</span>
          <span className="tabular-nums text-ink-secondary">
            {totalRows} {totalRows === 1 ? "row" : "rows"}
          </span>
          <span className="hidden text-ink-muted sm:inline">
            ({stepsTaken} {stepsTaken === 1 ? "hop" : "hops"} ·{" "}
            {(totalLatencyMs / 1000).toFixed(1)}s total)
          </span>
        </div>

        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform duration-200 ${
            expanded ? "rotate-180" : ""
          }`}
        />
      </button>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="overflow-hidden border-t border-hairline"
          >
            <div className="divide-y divide-hairline">
              {traces.map((trace, idx) => {
                const argsText =
                  Object.keys(trace.arguments).length === 0
                    ? "{}"
                    : JSON.stringify(trace.arguments);
                const payloadOpen = openPayloadIndex === idx;

                return (
                  <div key={`${trace.tool_name}-${idx}`} className="p-2.5">
                    <div className="flex items-start justify-between gap-2 font-mono text-[11px]">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="border border-hairline bg-subtle px-1 py-0.2 text-[10px] text-ink-muted">
                            STEP {trace.step}
                          </span>
                          <span className="font-semibold text-ink">
                            {trace.tool_name}
                          </span>
                          {trace.is_error && (
                            <span className="border border-critical-border bg-critical-bg px-1 py-0.2 text-[10px] text-critical">
                              ERROR
                            </span>
                          )}
                        </div>
                        <div className="mt-1 truncate text-[10px] text-ink-muted">
                          args: <span className="text-ink-secondary">{argsText}</span>
                        </div>
                        {trace.error_message && (
                          <div className="mt-1 text-[10px] text-critical">
                            {trace.error_message}
                          </div>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-2 text-[10px] tabular-nums">
                        <span className="text-ink-secondary">
                          {trace.latency_ms}ms
                        </span>
                        <span className="border border-hairline bg-subtle px-1.5 py-0.2 text-ink">
                          {trace.rows_returned}r
                        </span>
                        {trace.result_preview !== undefined && (
                          <button
                            type="button"
                            onClick={() =>
                              setOpenPayloadIndex(payloadOpen ? null : idx)
                            }
                            title="Inspect SQL JSON payload"
                            className={`flex items-center gap-1 border px-1.5 py-0.2 transition-colors ${
                              payloadOpen
                                ? "border-ink bg-invert text-invert-fg"
                                : "border-hairline bg-surface text-ink-muted hover:text-ink"
                            }`}
                          >
                            <Code2 className="h-2.5 w-2.5" />
                            <span>JSON</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {payloadOpen && trace.result_preview !== undefined && (
                      <pre className="mt-2 max-h-44 overflow-auto border border-hairline bg-subtle p-2 font-mono text-[10px] leading-relaxed text-ink-secondary">
                        {JSON.stringify(trace.result_preview, null, 2)}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
