"use client";

import { useSyncExternalStore } from "react";
import {
  Command,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  RefreshCw,
  Sun,
} from "lucide-react";

interface TopBarProps {
  healthState: "connecting" | "online" | "offline";
  healthLatencyMs: number | null;
  isRefreshing: boolean;
  onRefresh: () => void;
  onOpenCommandPalette: () => void;
  copilotOpen: boolean;
  onToggleCopilot: () => void;
  pendingReviewsCount: number;
}

const themeListeners = new Set<() => void>();

function notifyThemeListeners() {
  for (const listener of themeListeners) {
    listener();
  }
}

function getSystemScheme(): "light" | "dark" {
  if (typeof window === "undefined") return "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function getRenderedScheme(): "light" | "dark" {
  if (typeof window === "undefined") return "dark";
  try {
    const stored = localStorage.getItem("color-scheme");
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    // ignore storage errors
  }
  return getSystemScheme();
}

function applyDomScheme(storedValue: string | null) {
  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="color-scheme"]'
  );
  if (storedValue === "light" || storedValue === "dark") {
    if (meta) meta.content = storedValue;
    document.documentElement.dataset.theme = storedValue;
  } else {
    if (meta) meta.content = "light dark";
    delete document.documentElement.dataset.theme;
  }
}

function subscribeTheme(callback: () => void): () => void {
  themeListeners.add(callback);
  const mql = window.matchMedia("(prefers-color-scheme: dark)");
  const onStorage = (e: StorageEvent) => {
    if (e.key === "color-scheme") {
      applyDomScheme(e.newValue);
      callback();
    }
  };
  mql.addEventListener("change", callback);
  window.addEventListener("storage", onStorage);
  return () => {
    themeListeners.delete(callback);
    mql.removeEventListener("change", callback);
    window.removeEventListener("storage", onStorage);
  };
}

export function TopBar({
  healthState,
  healthLatencyMs,
  isRefreshing,
  onRefresh,
  onOpenCommandPalette,
  copilotOpen,
  onToggleCopilot,
  pendingReviewsCount,
}: TopBarProps) {
  const scheme = useSyncExternalStore<"light" | "dark">(
    subscribeTheme,
    getRenderedScheme,
    () => "dark"
  );

  function handleToggleTheme() {
    const current = getRenderedScheme();
    const target: "light" | "dark" = current === "dark" ? "light" : "dark";
    const system = getSystemScheme();

    try {
      if (target === system) {
        localStorage.removeItem("color-scheme");
        applyDomScheme(null);
      } else {
        localStorage.setItem("color-scheme", target);
        applyDomScheme(target);
      }
    } catch {
      applyDomScheme(target);
    }
    notifyThemeListeners();
  }

  return (
    <header className="sticky top-0 z-20 flex h-13 shrink-0 items-center justify-between border-b border-hairline bg-surface/95 px-4 backdrop-blur-xs sm:px-6">
      {/* Brand Lockup + Live Telemetry Status */}
      <div className="flex items-center gap-3.5">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex h-6 w-6 items-center justify-center border border-ink bg-invert text-[11px] font-bold tracking-tighter text-invert-fg font-mono"
          >
            M
          </span>
          <div className="flex items-baseline gap-2">
            <span className="text-sm font-semibold tracking-tight text-ink">
              MONOLITH
            </span>
            <span className="hidden text-xs text-ink-muted font-mono sm:inline">
              {"// OPS COMMAND"}
            </span>
          </div>
        </div>

        <span className="hidden h-3.5 w-px bg-hairline sm:inline-block" />

        {/* Backend Connection Status Pill */}
        <div className="flex items-center gap-2 border border-hairline bg-subtle px-2.5 py-1 text-[11px] font-mono">
          {healthState === "online" && (
            <>
              <span className="h-1.5 w-1.5 rounded-full bg-ok" />
              <span className="text-ink-secondary">PG16 LIVE</span>
              {healthLatencyMs !== null && (
                <span className="text-ink-muted tabular-nums">
                  {healthLatencyMs}ms
                </span>
              )}
            </>
          )}
          {healthState === "connecting" && (
            <>
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-warning" />
              <span className="text-ink-secondary">WAKING API...</span>
            </>
          )}
          {healthState === "offline" && (
            <>
              <span className="h-1.5 w-1.5 rounded-full bg-critical" />
              <span className="text-critical">API OFFLINE</span>
            </>
          )}
        </div>
      </div>

      {/* Right Action Controls */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="flex h-8 items-center gap-2.5 border border-hairline bg-subtle px-2.5 text-xs text-ink-secondary transition-colors hover:border-strong hover:bg-hover hover:text-ink"
          aria-label="Open quick command palette"
        >
          <Command className="h-3.5 w-3.5 text-ink-muted" />
          <span className="hidden md:inline">Quick jump or runbook...</span>
          <kbd className="border border-hairline bg-surface px-1.5 py-0.5 text-[10px] font-mono text-ink-muted">
            ⌘K
          </kbd>
        </button>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          title="Sync live database metrics"
          aria-label="Sync live database metrics"
          className="flex h-8 w-8 items-center justify-center border border-hairline bg-surface text-ink-secondary transition-colors hover:border-strong hover:bg-hover hover:text-ink disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
          />
        </button>

        <button
          type="button"
          onClick={handleToggleTheme}
          title={`Switch to ${scheme === "dark" ? "light" : "dark"} monochrome theme`}
          aria-label={`Switch to ${scheme === "dark" ? "light" : "dark"} theme`}
          className="flex h-8 w-8 items-center justify-center border border-hairline bg-surface text-ink-secondary transition-colors hover:border-strong hover:bg-hover hover:text-ink"
        >
          {scheme === "dark" ? (
            <Sun className="h-3.5 w-3.5" />
          ) : (
            <Moon className="h-3.5 w-3.5" />
          )}
        </button>

        <button
          type="button"
          onClick={onToggleCopilot}
          className={`flex h-8 items-center gap-2 border px-2.5 text-xs font-medium transition-colors ${
            copilotOpen
              ? "border-ink bg-invert text-invert-fg"
              : "border-hairline bg-surface text-ink hover:border-strong hover:bg-hover"
          }`}
          aria-expanded={copilotOpen}
        >
          {copilotOpen ? (
            <PanelRightClose className="h-3.5 w-3.5" />
          ) : (
            <PanelRightOpen className="h-3.5 w-3.5" />
          )}
          <span className="hidden sm:inline">Copilot</span>
          {pendingReviewsCount > 0 && !copilotOpen && (
            <span className="h-1.5 w-1.5 rounded-full bg-warning" />
          )}
        </button>
      </div>
    </header>
  );
}
