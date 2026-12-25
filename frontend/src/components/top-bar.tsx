"use client";

import { useSyncExternalStore } from "react";
import {
  ChevronRight,
  Moon,
  PanelLeft,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import type { ActiveTab, ChannelType } from "@/lib/types";
import { formatChannelName, formatTabTitle } from "@/lib/format";
import { cn } from "@/lib/utils";

interface TopBarProps {
  activeTab: ActiveTab;
  selectedChannel: ChannelType | "";
  onClearChannel: () => void;
  onToggleSidebar: () => void;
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

function getRenderedScheme(): "light" | "dark" {
  if (typeof window === "undefined") return "dark";
  const attr = document.documentElement.dataset.theme;
  if (attr === "light" || attr === "dark") return attr;
  try {
    const stored = localStorage.getItem("color-scheme");
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    // ignore storage errors
  }
  return window.matchMedia("(prefers-color-scheme: light)").matches
    ? "light"
    : "dark";
}

function applyDomScheme(target: "light" | "dark") {
  document.documentElement.dataset.theme = target;
  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="color-scheme"]'
  );
  if (meta) meta.content = target;
}

function subscribeTheme(callback: () => void): () => void {
  themeListeners.add(callback);
  const onStorage = (e: StorageEvent) => {
    if (
      e.key === "color-scheme" &&
      (e.newValue === "light" || e.newValue === "dark")
    ) {
      applyDomScheme(e.newValue);
      callback();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    themeListeners.delete(callback);
    window.removeEventListener("storage", onStorage);
  };
}

export function TopBar({
  activeTab,
  selectedChannel,
  onClearChannel,
  onToggleSidebar,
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
    const next: "light" | "dark" =
      getRenderedScheme() === "dark" ? "light" : "dark";
    try {
      localStorage.setItem("color-scheme", next);
    } catch {
      // ignore storage errors
    }
    applyDomScheme(next);
    notifyThemeListeners();
  }

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-hairline bg-shell/85 px-4 backdrop-blur-md sm:px-6">
      {/* Left: Sidebar Toggle + Clean Breadcrumb */}
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Toggle navigation sidebar"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary transition-colors hover:bg-hover hover:text-ink"
        >
          <PanelLeft className="h-4 w-4" />
        </button>

        <span className="h-4 w-px bg-hairline" />

        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-1.5 text-sm"
        >
          <span className="hidden text-ink-muted sm:inline">Dashboard</span>
          <ChevronRight className="hidden h-3.5 w-3.5 text-ink-faint sm:inline" />
          <span className="font-medium text-ink">
            {formatTabTitle(activeTab)}
          </span>
        </nav>

        {selectedChannel && (
          <button
            type="button"
            onClick={onClearChannel}
            className="ml-1 inline-flex items-center gap-1 rounded-full border border-hairline bg-surface px-2.5 py-0.5 text-xs font-medium text-ink-secondary transition-colors hover:border-strong hover:text-ink"
          >
            <span>{formatChannelName(selectedChannel)}</span>
            <X className="h-3 w-3" />
          </button>
        )}
      </div>

      {/* Right: Rounded SaaS Toolbar */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          aria-label="Open quick command search"
          className="flex h-8 items-center gap-2.5 rounded-lg border border-hairline bg-surface px-3 text-xs text-ink-muted shadow-2xs transition-colors hover:border-strong hover:text-ink"
        >
          <Search className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Search orders or actions...</span>
          <kbd className="rounded bg-subtle px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">
            ⌘K
          </kbd>
        </button>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          title="Refresh metrics"
          aria-label="Refresh metrics"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-hairline bg-surface text-ink-secondary shadow-2xs transition-colors hover:border-strong hover:bg-hover hover:text-ink disabled:opacity-50"
        >
          <RefreshCw
            className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")}
          />
        </button>

        <button
          type="button"
          onClick={handleToggleTheme}
          title={`Switch to ${scheme === "dark" ? "light" : "dark"} theme`}
          aria-label={`Switch to ${scheme === "dark" ? "light" : "dark"} theme`}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-hairline bg-surface text-ink-secondary shadow-2xs transition-colors hover:border-strong hover:bg-hover hover:text-ink"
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
          aria-expanded={copilotOpen}
          className={cn(
            "flex h-8 items-center gap-2 rounded-lg px-3 text-xs font-medium transition-all",
            copilotOpen
              ? "bg-invert text-invert-fg shadow-xs"
              : "border border-hairline bg-surface text-ink hover:border-strong hover:bg-hover"
          )}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Copilot</span>
          {pendingReviewsCount > 0 && !copilotOpen && (
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
          )}
        </button>
      </div>
    </header>
  );
}
