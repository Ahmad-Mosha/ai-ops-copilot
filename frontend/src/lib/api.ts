import type {
  ChannelType,
  CopilotAskResponse,
  CopilotAuditLogRead,
  DailyOpsSummary,
  DailyTrendsResult,
  DelayedOrdersResult,
  LowStockItem,
  ManualReviewProposalResult,
  ManualReviewRead,
  OrderForensicsDetail,
  OrderStatusType,
  OrderSummaryItem,
  PaymentDiscrepancyItem,
  ReviewStatusType,
} from "@/lib/types";

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"
).replace(/\/+$/, "");

export class ApiClientError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
  }
}

async function requestJson<T>(
  path: string,
  init?: RequestInit & {
    params?: Record<string, string | number | boolean | undefined | null>;
  }
): Promise<T> {
  const url = new URL(`${API_BASE_URL}${path}`);
  if (init?.params) {
    for (const [key, val] of Object.entries(init.params)) {
      if (val !== undefined && val !== null && val !== "") {
        url.searchParams.set(key, String(val));
      }
    }
  }

  const response = await fetch(url.toString(), {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const errBody = (await response.json()) as { detail?: unknown };
      if (typeof errBody.detail === "string") {
        detail = errBody.detail;
      } else if (Array.isArray(errBody.detail)) {
        detail = errBody.detail
          .map((item) =>
            typeof item === "object" && item && "msg" in item
              ? String((item as { msg: unknown }).msg)
              : JSON.stringify(item)
          )
          .join("; ");
      }
    } catch {
      // Keep fallback status message
    }
    throw new ApiClientError(detail, response.status);
  }

  return (await response.json()) as T;
}

export const opsApi = {
  health: async (): Promise<{
    status: string;
    database: string;
    latencyMs: number;
  }> => {
    const started = performance.now();
    const res = await requestJson<{ status: string; database: string }>(
      "/api/health"
    );
    return {
      ...res,
      latencyMs: Math.max(1, Math.round(performance.now() - started)),
    };
  },

  getSummary: (date?: string) =>
    requestJson<DailyOpsSummary>("/api/ops/summary", { params: { date } }),

  getTrends: (days = 14) =>
    requestJson<DailyTrendsResult>("/api/ops/trends", { params: { days } }),

  getOrders: (filters?: {
    channel?: ChannelType | "";
    status?: OrderStatusType | "";
    search?: string;
    limit?: number;
  }) =>
    requestJson<OrderSummaryItem[]>("/api/ops/orders", {
      params: {
        channel: filters?.channel || undefined,
        status: filters?.status || undefined,
        search: filters?.search || undefined,
        limit: filters?.limit ?? 75,
      },
    }),

  getOrderDetail: (orderId: number) =>
    requestJson<OrderForensicsDetail>(`/api/ops/orders/${orderId}`),

  getPaymentDiscrepancies: (filters?: {
    channel?: ChannelType | "";
    days?: number;
    limit?: number;
  }) =>
    requestJson<PaymentDiscrepancyItem[]>("/api/ops/payment-discrepancies", {
      params: {
        channel: filters?.channel || undefined,
        days: filters?.days,
        limit: filters?.limit ?? 75,
      },
    }),

  getDelayedOrders: (filters?: {
    channel?: ChannelType | "";
    min_hours_overdue?: number;
    group_by_reason?: boolean;
    limit?: number;
  }) =>
    requestJson<DelayedOrdersResult>("/api/ops/delayed-orders", {
      params: {
        channel: filters?.channel || undefined,
        min_hours_overdue: filters?.min_hours_overdue ?? 0,
        group_by_reason: filters?.group_by_reason ?? true,
        limit: filters?.limit ?? 75,
      },
    }),

  getInventory: (filters?: {
    category?: string;
    low_stock_only?: boolean;
    limit?: number;
  }) =>
    requestJson<LowStockItem[]>("/api/ops/inventory", {
      params: {
        category: filters?.category || undefined,
        low_stock_only: filters?.low_stock_only ?? true,
        limit: filters?.limit ?? 75,
      },
    }),

  getReviews: (status?: ReviewStatusType | "") =>
    requestJson<ManualReviewRead[]>("/api/reviews", {
      params: { status: status || undefined, limit: 75 },
    }),

  proposeReview: (orderId: number, reason: string) =>
    requestJson<ManualReviewProposalResult>("/api/reviews/propose", {
      method: "POST",
      body: JSON.stringify({ order_id: orderId, reason }),
    }),

  approveReview: (reviewId: number) =>
    requestJson<ManualReviewRead>(`/api/reviews/${reviewId}/approve`, {
      method: "POST",
    }),

  rejectReview: (reviewId: number) =>
    requestJson<ManualReviewRead>(`/api/reviews/${reviewId}/reject`, {
      method: "POST",
    }),

  askCopilot: (question: string, previousInteractionId?: string | null) =>
    requestJson<CopilotAskResponse>("/api/copilot/ask", {
      method: "POST",
      body: JSON.stringify({
        question,
        previous_interaction_id: previousInteractionId || null,
      }),
    }),

  getAuditLogs: (limit = 20) =>
    requestJson<CopilotAuditLogRead[]>("/api/copilot/audit-logs", {
      params: { limit },
    }),
};
