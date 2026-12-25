"use client";

import {
  AlertCircle,
  Boxes,
  ClipboardCheck,
  Clock,
  LayoutDashboard,
  Package,
  Search,
  ShoppingBag,
  Sparkles,
  X,
} from "lucide-react";
import type { ActiveTab, ChannelType, DailyOpsSummary } from "@/lib/types";
import { formatChannelName } from "@/lib/format";
import { cn } from "@/lib/utils";

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  selectedChannel: ChannelType | "";
  onSelectChannel: (channel: ChannelType | "") => void;
  summary: DailyOpsSummary | null;
  healthState: "connecting" | "online" | "offline";
  healthLatencyMs: number | null;
  onOpenCommandPalette: () => void;
  onOpenCopilot: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  selectedChannel,
  onSelectChannel,
  summary,
  healthState,
  healthLatencyMs,
  onOpenCommandPalette,
  onOpenCopilot,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
    badgeTone?: "neutral" | "amber" | "red";
  }> = [
    {
      id: "overview",
      label: "Overview",
      icon: LayoutDashboard,
    },
    {
      id: "discrepancies",
      label: "Discrepancies",
      icon: AlertCircle,
      badge: summary?.discrepancy_count,
      badgeTone:
        (summary?.discrepancy_count ?? 0) > 0 ? "red" : "neutral",
    },
    {
      id: "delays",
      label: "SLA Delays",
      icon: Clock,
      badge: summary?.delayed_orders_count,
      badgeTone:
        (summary?.delayed_orders_count ?? 0) > 0 ? "amber" : "neutral",
    },
    {
      id: "orders",
      label: "Orders",
      icon: ShoppingBag,
    },
    {
      id: "inventory",
      label: "Inventory",
      icon: Package,
      badge: summary?.low_stock_count,
      badgeTone: "neutral",
    },
    {
      id: "reviews",
      label: "Review Queue",
      icon: ClipboardCheck,
      badge: summary?.pending_reviews_count,
      badgeTone:
        (summary?.pending_reviews_count ?? 0) > 0 ? "amber" : "neutral",
    },
  ];

  const channels: Array<{ value: ChannelType | ""; label: string }> = [
    { value: "", label: "All Channels" },
    { value: "noon", label: "Noon" },
    { value: "amazon", label: "Amazon" },
    { value: "website", label: "Website" },
  ];

  const content = (
    <div className="flex h-full w-60 flex-col border-r border-hairline bg-sidebar px-3.5 py-4 select-none">
      {/* Brand Header */}
      <div className="flex items-center justify-between px-2 pb-5">
        <button
          type="button"
          onClick={() => {
            onSelectTab("overview");
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-invert text-invert-fg shadow-xs">
            <Boxes className="h-4 w-4" />
          </span>
          <div>
            <div className="text-sm font-semibold tracking-tight text-ink">
              OpsCopilot
            </div>
            <div className="text-[11px] text-ink-muted">
              Commerce Operations
            </div>
          </div>
        </button>

        {mobileOpen && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:bg-hover hover:text-ink lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Primary Navigation */}
      <div className="flex-1 space-y-6 overflow-y-auto">
        <div>
          <div className="mb-1.5 px-2.5 text-[11px] font-medium text-ink-muted">
            Views
          </div>
          <nav aria-label="Main views" className="space-y-0.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectTab(item.id);
                    onCloseMobile();
                  }}
                  className={cn(
                    "flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[13px] transition-colors",
                    active
                      ? "bg-hover font-medium text-ink"
                      : "text-ink-secondary hover:bg-hover/60 hover:text-ink"
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={cn(
                        "h-4 w-4",
                        active ? "text-ink" : "text-ink-muted"
                      )}
                    />
                    <span>{item.label}</span>
                  </span>

                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[11px] font-mono font-medium tabular-nums",
                        item.badgeTone === "red" &&
                          "bg-red-500/10 text-red-600 dark:text-red-400",
                        item.badgeTone === "amber" &&
                          "bg-amber-500/10 text-amber-600 dark:text-amber-400",
                        item.badgeTone === "neutral" &&
                          "bg-subtle text-ink-secondary"
                      )}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Channel Filter Scope */}
        <div>
          <div className="mb-1.5 px-2.5 text-[11px] font-medium text-ink-muted">
            Channel Scope
          </div>
          <div className="space-y-0.5">
            {channels.map((ch) => {
              const active = selectedChannel === ch.value;
              return (
                <button
                  key={ch.value || "all"}
                  type="button"
                  onClick={() => {
                    onSelectChannel(ch.value);
                    onCloseMobile();
                  }}
                  className={cn(
                    "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[13px] transition-colors",
                    active
                      ? "bg-hover font-medium text-ink"
                      : "text-ink-secondary hover:bg-hover/60 hover:text-ink"
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full",
                        active ? "bg-ink" : "bg-ink-faint"
                      )}
                    />
                    <span>
                      {ch.value ? formatChannelName(ch.value) : ch.label}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Quick Shortcuts */}
        <div>
          <div className="mb-1.5 px-2.5 text-[11px] font-medium text-ink-muted">
            Workspace
          </div>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => {
                onCloseMobile();
                onOpenCopilot();
              }}
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[13px] text-ink-secondary transition-colors hover:bg-hover/60 hover:text-ink"
            >
              <span className="flex items-center gap-2.5">
                <Sparkles className="h-4 w-4 text-ink-muted" />
                <span>AI Copilot</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                onCloseMobile();
                onOpenCommandPalette();
              }}
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[13px] text-ink-secondary transition-colors hover:bg-hover/60 hover:text-ink"
            >
              <span className="flex items-center gap-2.5">
                <Search className="h-4 w-4 text-ink-muted" />
                <span>Quick Search</span>
              </span>
              <kbd className="rounded-md border border-hairline bg-surface px-1.5 py-0.5 text-[10px] text-ink-muted">
                ⌘K
              </kbd>
            </button>
          </div>
        </div>
      </div>

      {/* Subtle System Health Footer Card */}
      <div className="mt-4 rounded-xl border border-hairline bg-surface p-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-medium text-ink">
            <span
              className={cn(
                "h-2 w-2 rounded-full",
                healthState === "online" && "bg-emerald-500",
                healthState === "connecting" && "animate-pulse bg-amber-500",
                healthState === "offline" && "bg-red-500"
              )}
            />
            <span>
              {healthState === "online"
                ? "PostgreSQL Live"
                : healthState === "connecting"
                  ? "Connecting..."
                  : "API Offline"}
            </span>
          </div>
          {healthState === "online" && healthLatencyMs !== null && (
            <span className="font-mono text-[11px] tabular-nums text-ink-muted">
              {healthLatencyMs} ms
            </span>
          )}
        </div>
        <p className="mt-1 text-[11px] text-ink-muted">
          Read-only SQL guardrails active
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden h-full shrink-0 lg:block">{content}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
