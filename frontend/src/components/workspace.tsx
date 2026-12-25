"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { API_BASE_URL, opsApi } from "@/lib/api";
import type {
  ActiveTab,
  ChannelType,
  DailyOpsSummary,
  DailyTrendPoint,
  DelayedOrdersResult,
  LowStockItem,
  ManualReviewRead,
  OrderStatusType,
  OrderSummaryItem,
  PaymentDiscrepancyItem,
  ReviewStatusType,
} from "@/lib/types";
import { Sidebar } from "@/components/sidebar";
import { TopBar } from "@/components/top-bar";
import { OverviewDashboard } from "@/components/overview-dashboard";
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

  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const [selectedChannel, setSelectedChannel] = useState<ChannelType | "">("");

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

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
  const [trends, setTrends] = useState<DailyTrendPoint[]>([]);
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

  const [inspectedOrderId, setInspectedOrderId] = useState<number | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);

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

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(orderSearch), 220);
    return () => window.clearTimeout(t);
  }, [orderSearch]);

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
      trendsRes,
      discRes,
      delayRes,
      ordersRes,
      invRes,
      revRes,
    ] = await Promise.all([
      opsApi.health(),
      opsApi.getSummary(),
      opsApi.getTrends(14),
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
      trendsRes,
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
      setTrends(bundle.trendsRes.points);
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

  const lowStockOverviewItems = useMemo(
    () => inventory.filter((item) => item.quantity <= item.reorder_level),
    [inventory]
  );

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
    <div className="flex h-dvh overflow-hidden bg-shell text-ink">
      {/* Left SaaS Sidebar Navigation */}
      {sidebarOpen && (
        <Sidebar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          selectedChannel={selectedChannel}
          onSelectChannel={setSelectedChannel}
          summary={summary}
          healthState={healthState}
          healthLatencyMs={healthLatencyMs}
          onOpenCommandPalette={() => setPaletteOpen(true)}
          onOpenCopilot={() => {
            if (typeof window !== "undefined" && window.innerWidth < 1024) {
              setMobileCopilotOpen(true);
            } else {
              setCopilotOpen(true);
            }
          }}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />
      )}

      {/* Mobile Sidebar when Desktop Sidebar Collapsed */}
      {!sidebarOpen && mobileSidebarOpen && (
        <Sidebar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          selectedChannel={selectedChannel}
          onSelectChannel={setSelectedChannel}
          summary={summary}
          healthState={healthState}
          healthLatencyMs={healthLatencyMs}
          onOpenCommandPalette={() => setPaletteOpen(true)}
          onOpenCopilot={() => setMobileCopilotOpen(true)}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />
      )}

      {/* Right Workspace Column (TopBar + Main Canvas + Docked Rounded Copilot) */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar
          activeTab={activeTab}
          selectedChannel={selectedChannel}
          onClearChannel={() => setSelectedChannel("")}
          onToggleSidebar={() => {
            if (typeof window !== "undefined" && window.innerWidth < 1024) {
              setMobileSidebarOpen((p) => !p);
            } else {
              setSidebarOpen((p) => !p);
            }
          }}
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

        {backendError && (
          <div className="mx-4 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-xs text-amber-600 dark:text-amber-400 sm:mx-6">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                Cannot reach FastAPI backend at{" "}
                <strong className="font-medium">{API_BASE_URL}</strong> (
                {backendError}). It may be starting up.
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleManualRefresh()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-hover"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Retry</span>
            </button>
          </div>
        )}

        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* Scrollable Main Dashboard Area */}
          <main className="min-h-0 min-w-0 flex-1 overflow-y-auto">
            {activeTab === "overview" ? (
              <OverviewDashboard
                summary={summary}
                trends={trends}
                discrepancies={discrepancies}
                delayedData={delayedData}
                lowStockItems={lowStockOverviewItems}
                loading={loadingInitial}
                onSelectTab={setActiveTab}
                onSelectChannel={setSelectedChannel}
                onInspectOrder={(id) => setInspectedOrderId(id)}
                onAskCopilot={(prompt) => void handleSendCopilotPrompt(prompt)}
              />
            ) : (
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
            )}
          </main>

          {/* Docked Floating Rounded AI Copilot Panel */}
          {copilotOpen && (
            <div className="hidden h-full w-[380px] shrink-0 p-3 pl-0 lg:block xl:w-[410px]">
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
      </div>

      {/* Mobile Copilot Overlay */}
      {mobileCopilotOpen && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/50 p-3 backdrop-blur-xs lg:hidden">
          <div className="h-full w-full max-w-md">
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

      {/* Slide-Over Order Inspector & Cmd+K Dialog */}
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
