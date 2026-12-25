from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

from app.schemas.review import ManualReviewRead, Money

ChannelType = Literal["noon", "amazon", "website"]
OrderStatusType = Literal["pending", "processing", "shipped", "delivered", "cancelled"]
DiscrepancyType = Literal["UNPAID", "UNDERPAID", "OVERCHARGED_DUPLICATE"]


class ChannelBreakdownItem(BaseModel):
    channel: ChannelType
    order_count: int
    revenue: Money


class DailyOpsSummary(BaseModel):
    target_date: date
    order_volume: int
    cancelled_orders: int
    gross_revenue: Money
    captured_revenue: Money
    discrepancy_count: int
    today_discrepancy_count: int
    delayed_orders_count: int
    low_stock_count: int
    out_of_stock_count: int
    pending_reviews_count: int
    channel_breakdown: list[ChannelBreakdownItem]


class DailyTrendPoint(BaseModel):
    day: date
    order_count: int
    revenue: Money
    captured_revenue: Money
    noon_revenue: Money
    amazon_revenue: Money
    website_revenue: Money
    discrepancy_count: int


class DailyTrendsResult(BaseModel):
    days: int
    points: list[DailyTrendPoint]


class PaymentDiscrepancyItem(BaseModel):
    order_id: int
    channel: ChannelType
    customer_name: str
    customer_city: str
    order_status: OrderStatusType
    order_total: Money
    captured_amount: Money
    delta_amount: Money
    captured_payments_count: int
    failed_payments_count: int
    payment_methods: list[str]
    discrepancy_type: DiscrepancyType
    has_active_review: bool
    created_at: datetime


class DelayedOrderItem(BaseModel):
    order_id: int
    channel: ChannelType
    customer_name: str
    customer_city: str
    status: OrderStatusType
    total_amount: Money
    delay_reason: str
    sla_deadline: datetime
    hours_overdue: float
    has_active_review: bool
    created_at: datetime


class DelayReasonBucket(BaseModel):
    delay_reason: str
    delayed_count: int
    avg_hours_overdue: float
    max_hours_overdue: float
    affected_channels: list[str]


class DelayedOrdersResult(BaseModel):
    total_delayed: int
    reason_breakdown: list[DelayReasonBucket]
    orders: list[DelayedOrderItem]


class LowStockItem(BaseModel):
    id: int
    sku: str
    name: str
    category: str
    quantity: int
    reorder_level: int
    shortage_units: int
    is_out_of_stock: bool
    cost: Money
    impacted_delayed_orders: int


class OrderSummaryItem(BaseModel):
    id: int
    channel: ChannelType
    customer_name: str
    customer_city: str
    total_amount: Money
    captured_amount: Money
    status: OrderStatusType
    delay_reason: str | None = None
    sla_deadline: datetime
    is_overdue: bool
    has_discrepancy: bool
    review_status: str | None = None
    created_at: datetime


class OrderLineItemDetail(BaseModel):
    id: int
    product_id: int
    sku: str
    product_name: str
    category: str
    quantity: int
    unit_price: Money
    line_total: Money
    current_stock: int
    reorder_level: int


class PaymentRecordDetail(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    amount: Money
    status: str
    method: str
    created_at: datetime


class OrderForensicsDetail(BaseModel):
    id: int
    channel: ChannelType
    customer_name: str
    customer_city: str
    status: OrderStatusType
    total_amount: Money
    captured_amount: Money
    delta_amount: Money
    discrepancy_type: DiscrepancyType | None = None
    delay_reason: str | None = None
    sla_deadline: datetime
    is_overdue: bool
    hours_overdue: float
    created_at: datetime
    items: list[OrderLineItemDetail]
    payments: list[PaymentRecordDetail]
    reviews: list[ManualReviewRead]
