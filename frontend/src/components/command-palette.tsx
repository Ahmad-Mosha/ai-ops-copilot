"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Layers,
  RefreshCw,
  Search,
  Sparkles,
} from "lucide-react";
import type { ActiveTab } from "@/lib/types";
import { STARTER_PROMPTS } from "@/components/copilot-panel";
import { cn } from "@/lib/utils";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onSelectTab: (tab: ActiveTab) => void;
  onInspectOrder: (orderId: number) => void;
  onAskCopilot: (prompt: string) => void;
  onRefresh: () => void;
}

interface PaletteAction {
  id: string;
  group: string;
  label: string;
  hint: string;
  icon: "view" | "ai" | "order" | "action";
  run: () => void;
}

export function CommandPalette({
  open,
  onClose,
  onSelectTab,
  onInspectOrder,
  onAskCopilot,
  onRefresh,
}: CommandPaletteProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const pressedOutsideRef = useRef(false);

  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
      window.setTimeout(() => inputRef.current?.focus(), 10);
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  function handleDialogClose() {
    setQuery("");
    setActiveIndex(0);
    onClose();
  }

  const actions = useMemo<PaletteAction[]>(() => {
    const list: PaletteAction[] = [];

    const cleanedDigits = query.trim().replace(/^#|^ORD-/i, "");
    if (/^\d{4,6}$/.test(cleanedDigits)) {
      const orderNum = Number.parseInt(cleanedDigits, 10);
      list.push({
        id: `inspect-${orderNum}`,
        group: "Order Lookup",
        label: `Inspect Order #${orderNum}`,
        hint: "Enter",
        icon: "order",
        run: () => {
          handleDialogClose();
          onInspectOrder(orderNum);
        },
      });
    }

    const viewActions: Array<{ tab: ActiveTab; label: string }> = [
      { tab: "overview", label: "Go to Overview Dashboard" },
      { tab: "discrepancies", label: "Go to Payment Discrepancies" },
      { tab: "delays", label: "Go to SLA Delayed Orders" },
      { tab: "orders", label: "Go to All Multi-Channel Orders" },
      { tab: "inventory", label: "Go to Inventory & Stock Health" },
      { tab: "reviews", label: "Go to Manual Review Queue" },
    ];

    for (const v of viewActions) {
      list.push({
        id: `tab-${v.tab}`,
        group: "Navigation",
        label: v.label,
        hint: "View",
        icon: "view",
        run: () => {
          handleDialogClose();
          onSelectTab(v.tab);
        },
      });
    }

    for (const p of STARTER_PROMPTS) {
      list.push({
        id: `ai-${p.tag}`,
        group: "AI Copilot",
        label: p.label,
        hint: p.tag,
        icon: "ai",
        run: () => {
          handleDialogClose();
          onAskCopilot(p.prompt);
        },
      });
    }

    list.push({
      id: "sync-db",
      group: "System",
      label: "Refresh Live Database Metrics",
      hint: "Sync",
      icon: "action",
      run: () => {
        handleDialogClose();
        onRefresh();
      },
    });

    if (!query.trim()) return list;
    const lower = query.toLowerCase();
    return list.filter(
      (item) =>
        item.label.toLowerCase().includes(lower) ||
        item.group.toLowerCase().includes(lower) ||
        item.hint.toLowerCase().includes(lower)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, onInspectOrder, onSelectTab, onAskCopilot, onRefresh]);

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) =>
        actions.length ? (prev + 1) % actions.length : 0
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        actions.length ? (prev - 1 + actions.length) % actions.length : 0
      );
    } else if (e.key === "Enter" && actions[activeIndex]) {
      e.preventDefault();
      actions[activeIndex].run();
    }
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

  return (
    <dialog
      ref={dialogRef}
      aria-label="Quick command palette"
      onClose={handleDialogClose}
      onKeyDown={handleKeyDown}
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
      className="mx-auto mt-[14vh] w-[92vw] max-w-lg overflow-hidden rounded-2xl border border-hairline bg-surface p-0 text-ink shadow-2xl"
    >
      <div className="flex flex-col">
        <div className="flex items-center gap-3 border-b border-hairline px-4 py-3.5">
          <Search className="h-4 w-4 text-ink-muted" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Search views, type #1142, or run an AI query..."
            className="flex-1 bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
          />
          <kbd className="rounded-md border border-hairline bg-subtle px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">
            Esc
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {actions.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-ink-muted">
              No matching views or commands.
            </div>
          ) : (
            actions.map((action, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={action.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => action.run()}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] transition-colors",
                    selected
                      ? "bg-hover font-medium text-ink"
                      : "text-ink-secondary hover:bg-hover/60 hover:text-ink"
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    {action.icon === "ai" && (
                      <Sparkles className="h-4 w-4 text-ink-muted" />
                    )}
                    {action.icon === "view" && (
                      <Layers className="h-4 w-4 text-ink-muted" />
                    )}
                    {action.icon === "order" && (
                      <ArrowRight className="h-4 w-4 text-ink-muted" />
                    )}
                    {action.icon === "action" && (
                      <RefreshCw className="h-4 w-4 text-ink-muted" />
                    )}
                    <span>{action.label}</span>
                  </div>
                  <span className="rounded-md bg-subtle px-2 py-0.5 text-[11px] text-ink-muted">
                    {action.hint}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </dialog>
  );
}
