"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { API_BASE_URL, opsApi } from "@/lib/api";
import type {
  ActiveTab,
  ChannelType,
  DailyOpsSummary,
  DelayedOrdersResult,
  LowStockItem,
  ManualReviewRead,
  OrderStatusType,
  OrderSummaryItem,
  PaymentDiscrepancyItem,
  ReviewStatusType,
} from "@/lib/types";
import { TopBar } from "@/components/top-bar";
import { KpiStrip } from "@/components/kpi-strip";
import { CommandCenter } from "@/components/command-center";
import { CopilotPanel, type ChatTurn } from "@/components/copilot-panel";
import { OrderDrawer } from "@/components/order-drawer";
import { CommandPalette } from "@/components/command-palette";

export function OperationsWorkspace() {
  const [healthState, setHealthState] = useState<
    "connecting" | "online" | "offline"
  >("connecting");
  const [healthLatencyMs, setHealthLatencyMs] = useState<number | null>(null);
  const [backendError, setBackendError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>("discrepancies");
  const [selectedChannel, setSelectedChannel] = useState<ChannelType | "">("");

  const [orderStatusFilter, setOrderStatusFilter] = useState<
    OrderStatusType | ""
  >("");
  const [orderSearch, setOrderSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const [lowStockOnly, setLowStockOnly] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [reviewStatusFilter, setReviewStatusFilter] = useState<
    ReviewStatusType | ""
  >("");

  const [summary, setSummary] = useState<DailyOpsSummary | null>(null);
  const [discrepancies, setDiscrepancies] = useState<PaymentDiscrepancyItem[]>(
    []
  );
  const [delayedData, setDelayedData] = useState<DelayedOrdersResult | null>(
    null
  );
  const [orders, setOrders] = useState<OrderSummaryItem[]>([]);
  const [inventory, setInventory] = useState<LowStockItem[]>([]);
  const [reviews, setReviews] = useState<ManualReviewRead[]>([]);

  const [loadingInitial, setLoadingInitial] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);

  // Slide-over Forensics Drawer & Command Palette
  const [inspectedOrderId, setInspectedOrderId] = useState<number | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Copilot Panel & Conversation State
  const [copilotOpen, setCopilotOpen] = useState(true);
  const [mobileCopilotOpen, setMobileCopilotOpen] = useState(false);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [previousInteractionId, setPreviousInteractionId] = useState<
    string | null
  >(null);
  const [isAsking, setIsAsking] = useState(false);
  const [resolvingReviewId, setResolvingReviewId] = useState<number | null>(
    null
  );

  // Debounce order search input
  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(orderSearch), 220);
    return () => window.clearTimeout(t);
  }, [orderSearch]);

  // Global Cmd+K / Ctrl+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const loadBundle = useCallback(async () => {
    const [
      healthRes,
      summaryRes,
      discRes,
      delayRes,
      ordersRes,
      invRes,
      revRes,
    ] = await Promise.all([
      opsApi.health(),
      opsApi.getSummary(),
      opsApi.getPaymentDiscrepancies({ channel: selectedChannel }),
      opsApi.getDelayedOrders({ channel: selectedChannel }),
      opsApi.getOrders({
        channel: selectedChannel,
        status: orderStatusFilter,
        search: debouncedSearch,
      }),
      opsApi.getInventory({
        category: categoryFilter,
        low_stock_only: lowStockOnly,
      }),
      opsApi.getReviews(reviewStatusFilter),
    ]);
    return {
      healthRes,
      summaryRes,
      discRes,
      delayRes,
      ordersRes,
      invRes,
      revRes,
    };
  }, [
    selectedChannel,
    orderStatusFilter,
    debouncedSearch,
    categoryFilter,
    lowStockOnly,
    reviewStatusFilter,
  ]);

  const applyBundle = useCallback(
    (bundle: Awaited<ReturnType<typeof loadBundle>>) => {
      setHealthState("online");
      setHealthLatencyMs(bundle.healthRes.latencyMs);
      setBackendError(null);

      setSummary(bundle.summaryRes);
      setDiscrepancies(bundle.discRes);
      setDelayedData(bundle.delayRes);
      setOrders(bundle.ordersRes);
      setInventory(bundle.invRes);
      setReviews(bundle.revRes);
      setLoadingInitial(false);
    },
    []
  );

  const fetchSnapshot = useCallback(async () => {
    try {
      const bundle = await loadBundle();
      applyBundle(bundle);
    } catch (err: unknown) {
      setHealthState("offline");
      setBackendError(
        err instanceof Error
          ? err.message
          : `Unable to reach FastAPI backend at ${API_BASE_URL}`
      );
      setLoadingInitial(false);
    }
  }, [loadBundle, applyBundle]);

  const handleManualRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await fetchSnapshot();
    } finally {
      setIsRefreshing(false);
    }
  }, [fetchSnapshot]);

  useEffect(() => {
    let cancelled = false;
    loadBundle()
      .then((bundle) => {
        if (!cancelled) applyBundle(bundle);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setHealthState("offline");
          setBackendError(
            err instanceof Error
              ? err.message
              : `Unable to reach FastAPI backend at ${API_BASE_URL}`
          );
          setLoadingInitial(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [loadBundle, applyBundle]);

  const liveReviewsById = useMemo(() => {
    const map = new Map<number, ManualReviewRead>();
    for (const r of reviews) {
      map.set(r.id, r);
    }
    return map;
  }, [reviews]);

  async function handleSendCopilotPrompt(prompt: string) {
    const trimmed = prompt.trim();
    if (!trimmed || isAsking) return;

    if (!copilotOpen) setCopilotOpen(true);
    setMobileCopilotOpen(true);

    const turnId = `turn-${Date.now()}`;
    setTurns((prev) => [
      ...prev,
      { id: turnId, question: trimmed, pending: true },
    ]);
    setIsAsking(true);

    try {
      const response = await opsApi.askCopilot(trimmed, previousInteractionId);
      setPreviousInteractionId(response.interaction_id || null);
      setTurns((prev) =>
        prev.map((t) =>
          t.id === turnId ? { ...t, pending: false, response } : t
        )
      );

      // If the Copilot proposed any manual reviews, refresh Command Center queues & KPIs immediately
      if (response.proposed_reviews.length > 0) {
        await fetchSnapshot();
        setRefreshVersion((v) => v + 1);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Copilot request failed. Check backend connection.";
      setTurns((prev) =>
        prev.map((t) =>
          t.id === turnId ? { ...t, pending: false, error: msg } : t
        )
      );
    } finally {
      setIsAsking(false);
    }
  }

  function handleResetCopilotThread() {
    setTurns([]);
    setPreviousInteractionId(null);
  }

  async function handleResolveReview(
    reviewId: number,
    action: "approve" | "reject"
  ) {
    setResolvingReviewId(reviewId);
    try {
      const updated =
        action === "approve"
          ? await opsApi.approveReview(reviewId)
          : await opsApi.rejectReview(reviewId);

      // Optimistically update local reviews list so Copilot cards & Queue reflect instantly
      setReviews((prev) => {
        const exists = prev.some((r) => r.id === updated.id);
        if (!exists) return [updated, ...prev];
        return prev.map((r) => (r.id === updated.id ? updated : r));
      });

      await fetchSnapshot();
      setRefreshVersion((v) => v + 1);
    } finally {
      setResolvingReviewId(null);
    }
  }

  async function handleDrawerReviewCreated(created: ManualReviewRead) {
    setReviews((prev) => [created, ...prev.filter((r) => r.id !== created.id)]);
    await fetchSnapshot();
    setRefreshVersion((v) => v + 1);
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-canvas text-ink">
      <TopBar
        healthState={healthState}
        healthLatencyMs={healthLatencyMs}
        isRefreshing={isRefreshing}
        onRefresh={() => void handleManualRefresh()}
        onOpenCommandPalette={() => setPaletteOpen(true)}
        copilotOpen={copilotOpen}
        onToggleCopilot={() => {
          if (typeof window !== "undefined" && window.innerWidth < 1024) {
            setMobileCopilotOpen((p) => !p);
          } else {
            setCopilotOpen((p) => !p);
          }
        }}
        pendingReviewsCount={summary?.pending_reviews_count ?? 0}
      />

      {/* Graceful Backend Offline / Waking-Up Banner */}
      {backendError && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-warning-border bg-warning-bg px-4 py-2.5 text-xs font-mono text-warning sm:px-6">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>
              Backend API unreachable at <strong>{API_BASE_URL}</strong> ({backendError}). If deployed on a cold-start tier, it may be waking up.
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleManualRefresh()}
            className="inline-flex items-center gap-1.5 border border-warning-border bg-surface px-2.5 py-1 text-[11px] text-ink hover:border-ink"
          >
            <RefreshCw className="h-3 w-3" />
            <span>Retry Connection</span>
          </button>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left: Operations Command Center */}
        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <KpiStrip
            summary={summary}
            loading={loadingInitial}
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            selectedChannel={selectedChannel}
            onSelectChannel={setSelectedChannel}
          />

          <CommandCenter
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            selectedChannel={selectedChannel}
            onSelectChannel={setSelectedChannel}
            discrepancies={discrepancies}
            delayedData={delayedData}
            orders={orders}
            inventory={inventory}
            reviews={reviews}
            orderStatusFilter={orderStatusFilter}
            onOrderStatusFilterChange={setOrderStatusFilter}
            orderSearch={orderSearch}
            onOrderSearchChange={setOrderSearch}
            lowStockOnly={lowStockOnly}
            onLowStockOnlyChange={setLowStockOnly}
            categoryFilter={categoryFilter}
            onCategoryFilterChange={setCategoryFilter}
            reviewStatusFilter={reviewStatusFilter}
            onReviewStatusFilterChange={setReviewStatusFilter}
            onInspectOrder={(id) => setInspectedOrderId(id)}
            onAskCopilot={(prompt) => void handleSendCopilotPrompt(prompt)}
            onResolveReview={handleResolveReview}
            resolvingReviewId={resolvingReviewId}
            loading={loadingInitial}
          />
        </main>

        {/* Right: Persistent Desktop Glass-Box AI Copilot */}
        {copilotOpen && (
          <div className="hidden h-full w-[400px] shrink-0 lg:block xl:w-[450px]">
            <CopilotPanel
              turns={turns}
              isAsking={isAsking}
              onSendPrompt={(p) => void handleSendCopilotPrompt(p)}
              onResetThread={handleResetCopilotThread}
              onInspectOrder={(id) => setInspectedOrderId(id)}
              liveReviewsById={liveReviewsById}
              onResolveReview={handleResolveReview}
              resolvingReviewId={resolvingReviewId}
            />
          </div>
        )}
      </div>

      {/* Mobile Copilot Slide-Over Sheet */}
      {mobileCopilotOpen && (
        <div className="fixed inset-0 z-30 flex justify-end bg-black/50 lg:hidden">
          <div className="h-full w-full max-w-md bg-surface">
            <CopilotPanel
              turns={turns}
              isAsking={isAsking}
              onSendPrompt={(p) => void handleSendCopilotPrompt(p)}
              onResetThread={handleResetCopilotThread}
              onInspectOrder={(id) => setInspectedOrderId(id)}
              liveReviewsById={liveReviewsById}
              onResolveReview={handleResolveReview}
              resolvingReviewId={resolvingReviewId}
              onCloseMobile={() => setMobileCopilotOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Top-Layer Native <dialog> Overlays */}
      <OrderDrawer
        orderId={inspectedOrderId}
        onClose={() => setInspectedOrderId(null)}
        onAskCopilot={(prompt) => void handleSendCopilotPrompt(prompt)}
        onResolveReview={handleResolveReview}
        onReviewCreated={(rev) => void handleDrawerReviewCreated(rev)}
        resolvingReviewId={resolvingReviewId}
        refreshVersion={refreshVersion}
      />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onSelectTab={setActiveTab}
        onInspectOrder={(id) => setInspectedOrderId(id)}
        onAskCopilot={(prompt) => void handleSendCopilotPrompt(prompt)}
        onRefresh={() => void handleManualRefresh()}
      />
    </div>
  );
}
