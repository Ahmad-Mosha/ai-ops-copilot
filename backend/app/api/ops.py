from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_readonly_db
from app.schemas.ops import (
    ChannelType,
    DailyOpsSummary,
    DailyTrendsResult,
    DelayedOrdersResult,
    LowStockItem,
    OrderForensicsDetail,
    OrderStatusType,
    OrderSummaryItem,
    PaymentDiscrepancyItem,
)
from app.services.ops_queries import (
    fetch_daily_ops_summary,
    fetch_daily_trends,
    fetch_delayed_orders,
    fetch_low_stock_items,
    fetch_order_forensics,
    fetch_orders_list,
    fetch_payment_discrepancies,
)

ReadOnlyDB = Annotated[AsyncSession, Depends(get_readonly_db)]

router = APIRouter(prefix="/ops", tags=["Operations Command Center"])


@router.get("/summary", response_model=DailyOpsSummary)
async def get_ops_summary(
    session: ReadOnlyDB,
    target_date: Annotated[date | None, Query(alias="date")] = None,
) -> DailyOpsSummary:
    return await fetch_daily_ops_summary(session, target_date=target_date)


@router.get("/trends", response_model=DailyTrendsResult)
async def get_trends(
    session: ReadOnlyDB,
    days: Annotated[int, Query(ge=7, le=90)] = 14,
) -> DailyTrendsResult:
    return await fetch_daily_trends(session, days=days)


@router.get("/orders", response_model=list[OrderSummaryItem])
async def get_orders(
    session: ReadOnlyDB,
    channel: ChannelType | None = None,
    status: OrderStatusType | None = None,
    search: str | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> list[OrderSummaryItem]:
    return await fetch_orders_list(
        session,
        channel=channel,
        status=status,
        search=search,
        limit=limit,
    )


@router.get("/orders/{order_id}", response_model=OrderForensicsDetail)
async def get_order_detail(
    session: ReadOnlyDB,
    order_id: Annotated[int, Path(ge=1)],
) -> OrderForensicsDetail:
    return await fetch_order_forensics(session, order_id=order_id)


@router.get("/payment-discrepancies", response_model=list[PaymentDiscrepancyItem])
async def get_discrepancies(
    session: ReadOnlyDB,
    channel: ChannelType | None = None,
    days: Annotated[int | None, Query(ge=1, le=365)] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> list[PaymentDiscrepancyItem]:
    return await fetch_payment_discrepancies(
        session,
        channel=channel,
        days=days,
        limit=limit,
    )


@router.get("/delayed-orders", response_model=DelayedOrdersResult)
async def get_delayed(
    session: ReadOnlyDB,
    channel: ChannelType | None = None,
    min_hours_overdue: Annotated[float, Query(ge=0.0)] = 0.0,
    group_by_reason: bool = True,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> DelayedOrdersResult:
    return await fetch_delayed_orders(
        session,
        channel=channel,
        min_hours_overdue=min_hours_overdue,
        group_by_reason=group_by_reason,
        limit=limit,
    )


@router.get("/inventory", response_model=list[LowStockItem])
async def get_inventory(
    session: ReadOnlyDB,
    category: str | None = None,
    low_stock_only: bool = True,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> list[LowStockItem]:
    return await fetch_low_stock_items(
        session,
        category=category,
        low_stock_only=low_stock_only,
        limit=limit,
    )
