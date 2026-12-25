export type ChannelType = "noon" | "amazon" | "website";

export type OrderStatusType =
  | "pending"
  | "processing"
  | "shipped"
  | "delivered"
  | "cancelled";

export type DiscrepancyType =
  | "UNPAID"
  | "UNDERPAID"
  | "OVERCHARGED_DUPLICATE";

export type ReviewStatusType = "proposed" | "approved" | "rejected";

export interface ChannelBreakdownItem {
  channel: ChannelType;
  order_count: number;
  revenue: number;
}

export interface DailyOpsSummary {
  target_date: string;
  order_volume: number;
  cancelled_orders: number;
  gross_revenue: number;
  captured_revenue: number;
  discrepancy_count: number;
  today_discrepancy_count: number;
  delayed_orders_count: number;
  low_stock_count: number;
  out_of_stock_count: number;
  pending_reviews_count: number;
  channel_breakdown: ChannelBreakdownItem[];
}

export interface DailyTrendPoint {
  day: string;
  order_count: number;
  revenue: number;
  captured_revenue: number;
  noon_revenue: number;
  amazon_revenue: number;
  website_revenue: number;
  discrepancy_count: number;
}

export interface DailyTrendsResult {
  days: number;
  points: DailyTrendPoint[];
}

export interface PaymentDiscrepancyItem {
  order_id: number;
  channel: ChannelType;
  customer_name: string;
  customer_city: string;
  order_status: OrderStatusType;
  order_total: number;
  captured_amount: number;
  delta_amount: number;
  captured_payments_count: number;
  failed_payments_count: number;
  payment_methods: string[];
  discrepancy_type: DiscrepancyType;
  has_active_review: boolean;
  created_at: string;
}

export interface DelayedOrderItem {
  order_id: number;
  channel: ChannelType;
  customer_name: string;
  customer_city: string;
  status: OrderStatusType;
  total_amount: number;
  delay_reason: string;
  sla_deadline: string;
  hours_overdue: number;
  has_active_review: boolean;
  created_at: string;
}

export interface DelayReasonBucket {
  delay_reason: string;
  delayed_count: number;
  avg_hours_overdue: number;
  max_hours_overdue: number;
  affected_channels: string[];
}

export interface DelayedOrdersResult {
  total_delayed: number;
  reason_breakdown: DelayReasonBucket[];
  orders: DelayedOrderItem[];
}

export interface LowStockItem {
  id: number;
  sku: string;
  name: string;
  category: string;
  quantity: number;
  reorder_level: number;
  shortage_units: number;
  is_out_of_stock: boolean;
  cost: number;
  impacted_delayed_orders: number;
}

export interface OrderSummaryItem {
  id: number;
  channel: ChannelType;
  customer_name: string;
  customer_city: string;
  total_amount: number;
  captured_amount: number;
  status: OrderStatusType;
  delay_reason: string | null;
  sla_deadline: string;
  is_overdue: boolean;
  has_discrepancy: boolean;
  review_status: string | null;
  created_at: string;
}

export interface OrderLineItemDetail {
  id: number;
  product_id: number;
  sku: string;
  product_name: string;
  category: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  current_stock: number;
  reorder_level: number;
}

export interface PaymentRecordDetail {
  id: number;
  amount: number;
  status: string;
  method: string;
  created_at: string;
}

export interface ManualReviewRead {
  id: number;
  order_id: number;
  order_channel?: string | null;
  customer_name?: string | null;
  order_total?: number | null;
  reason: string;
  status: ReviewStatusType;
  created_at: string;
  resolved_at: string | null;
}

export interface ManualReviewProposalResult {
  review: ManualReviewRead;
  already_existed: boolean;
}

export interface OrderForensicsDetail {
  id: number;
  channel: ChannelType;
  customer_name: string;
  customer_city: string;
  status: OrderStatusType;
  total_amount: number;
  captured_amount: number;
  delta_amount: number;
  discrepancy_type: DiscrepancyType | null;
  delay_reason: string | null;
  sla_deadline: string;
  is_overdue: boolean;
  hours_overdue: number;
  created_at: string;
  items: OrderLineItemDetail[];
  payments: PaymentRecordDetail[];
  reviews: ManualReviewRead[];
}

export interface ToolTraceStep {
  step: number;
  tool_name: string;
  arguments: Record<string, unknown>;
  latency_ms: number;
  rows_returned: number;
  is_error: boolean;
  error_message?: string | null;
  result_preview?: unknown;
}

export interface CopilotAskResponse {
  answer: string;
  interaction_id: string;
  language: string;
  steps_taken: number;
  total_latency_ms: number;
  tool_traces: ToolTraceStep[];
  proposed_reviews: ManualReviewRead[];
  audit_log_id: number;
}

export interface CopilotAuditLogRead {
  id: number;
  question: string;
  tools_called: Array<{
    step: number;
    tool: string;
    args: Record<string, unknown>;
    latency_ms: number;
    rows_returned: number;
    is_error?: boolean;
  }>;
  latency_ms: number;
  created_at: string;
}

export type ActiveTab =
  | "overview"
  | "discrepancies"
  | "delays"
  | "orders"
  | "inventory"
  | "reviews";
