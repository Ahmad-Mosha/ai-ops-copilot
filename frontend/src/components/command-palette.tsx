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
        group: "Direct Forensics Lookup",
        label: `Inspect Order #${orderNum} in Forensics Drawer`,
        hint: "ENTER",
        icon: "order",
        run: () => {
          onClose();
          onInspectOrder(orderNum);
        },
      });
    }

    const viewActions: Array<{ tab: ActiveTab; label: string; hint: string }> = [
      {
        tab: "discrepancies",
        label: "Switch to Payment Discrepancies View",
        hint: "VIEW",
      },
      { tab: "delays", label: "Switch to SLA Delayed Orders View", hint: "VIEW" },
      { tab: "orders", label: "Switch to All Multi-Channel Orders", hint: "VIEW" },
      {
        tab: "inventory",
        label: "Switch to Inventory & Stockouts View",
        hint: "VIEW",
      },
      {
        tab: "reviews",
        label: "Switch to Manual Review Queue (HITL)",
        hint: "VIEW",
      },
    ];

    for (const v of viewActions) {
      list.push({
        id: `tab-${v.tab}`,
        group: "Command Center Views",
        label: v.label,
        hint: v.hint,
        icon: "view",
        run: () => {
          onClose();
          onSelectTab(v.tab);
        },
      });
    }

    for (const p of STARTER_PROMPTS) {
      list.push({
        id: `ai-${p.tag}`,
        group: "AI Copilot Runbooks",
        label: p.label,
        hint: p.tag,
        icon: "ai",
        run: () => {
          onClose();
          onAskCopilot(p.prompt);
        },
      });
    }

    list.push({
      id: "sync-db",
      group: "System",
      label: "Sync Live PostgreSQL 16 Metrics",
      hint: "SYNC",
      icon: "action",
      run: () => {
        onClose();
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
  }, [query, onClose, onInspectOrder, onSelectTab, onAskCopilot, onRefresh]);

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (actions.length ? (prev + 1) % actions.length : 0));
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
      className="mx-auto mt-[14vh] w-[92vw] max-w-lg border border-strong bg-surface p-0 text-ink shadow-2xl"
    >
      <div className="flex flex-col">
        <div className="flex items-center gap-2.5 border-b border-hairline px-3.5 py-3">
          <Search className="h-4 w-4 text-ink-muted" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Type #1142 to inspect order, switch views, or run AI audit..."
            className="flex-1 bg-transparent text-xs font-mono text-ink placeholder:text-ink-muted focus:outline-none"
          />
          <kbd className="border border-hairline bg-subtle px-1.5 py-0.5 text-[10px] font-mono text-ink-muted">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-1.5">
          {actions.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs font-mono text-ink-muted">
              No matching command or order ID.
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
                  className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs transition-colors ${
                    selected
                      ? "bg-invert text-invert-fg"
                      : "text-ink hover:bg-hover"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    {action.icon === "ai" && <Sparkles className="h-3.5 w-3.5" />}
                    {action.icon === "view" && <Layers className="h-3.5 w-3.5" />}
                    {action.icon === "order" && (
                      <ArrowRight className="h-3.5 w-3.5" />
                    )}
                    {action.icon === "action" && (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    <span>{action.label}</span>
                  </div>
                  <span
                    className={`font-mono text-[10px] ${
                      selected ? "opacity-80" : "text-ink-muted"
                    }`}
                  >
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
