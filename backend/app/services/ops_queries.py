from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal

from sqlalchemy import Boolean, Date, DateTime, Float, Integer, Text, bindparam, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.exceptions import NotFoundError
from app.models import ORDER_CHANNELS
from app.schemas.ops import (
    ChannelBreakdownItem,
    DailyOpsSummary,
    DailyTrendPoint,
    DailyTrendsResult,
    DelayedOrderItem,
    DelayedOrdersResult,
    DelayReasonBucket,
    DiscrepancyType,
    LowStockItem,
    OrderForensicsDetail,
    OrderLineItemDetail,
    OrderSummaryItem,
    PaymentDiscrepancyItem,
    PaymentRecordDetail,
)
from app.schemas.review import ManualReviewRead

settings = get_settings()


def clamp_limit(limit: int | None = None) -> int:
    """Enforce read-only query row bounds (default 50, max 100)."""
    raw = settings.db_read_tool_default_limit if limit is None else limit
    return max(1, min(int(raw), settings.db_read_tool_max_limit))


def classify_discrepancy(order_total: Decimal, captured_amount: Decimal) -> DiscrepancyType | None:
    if captured_amount == order_total:
        return None
    if captured_amount == Decimal("0.00"):
        return "UNPAID"
    if captured_amount < order_total:
        return "UNDERPAID"
    return "OVERCHARGED_DUPLICATE"


async def fetch_daily_ops_summary(
    session: AsyncSession,
    target_date: date | None = None,
) -> DailyOpsSummary:
    effective_date = target_date or datetime.now(UTC).date()
    day_start = datetime.combine(effective_date, time.min, tzinfo=UTC)
    day_end = day_start + timedelta(days=1)
    now = datetime.now(UTC)

    kpi_stmt = text(
        """
        WITH payment_rollup AS (
            SELECT
                order_id,
                COALESCE(SUM(amount) FILTER (WHERE status = 'captured'), 0::numeric(10, 2))
                    AS captured_amount
            FROM payments
            GROUP BY order_id
        ),
        day_orders AS (
            SELECT
                o.id,
                o.channel,
                o.status,
                o.total_amount,
                COALESCE(pr.captured_amount, 0::numeric(10, 2)) AS captured_amount
            FROM orders o
            LEFT JOIN payment_rollup pr ON pr.order_id = o.id
            WHERE o.created_at >= :day_start AND o.created_at < :day_end
        )
        SELECT
            COUNT(*) FILTER (WHERE status != 'cancelled') AS order_volume,
            COUNT(*) FILTER (WHERE status = 'cancelled') AS cancelled_orders,
            COALESCE(SUM(total_amount) FILTER (WHERE status != 'cancelled'), 0::numeric(10, 2))
                AS gross_revenue,
            COALESCE(SUM(captured_amount) FILTER (WHERE status != 'cancelled'), 0::numeric(10, 2))
                AS captured_revenue,
            COUNT(*) FILTER (
                WHERE status != 'cancelled' AND captured_amount != total_amount
            ) AS today_discrepancy_count,
            (
                SELECT COUNT(*)
                FROM orders o2
                LEFT JOIN payment_rollup pr2 ON pr2.order_id = o2.id
                WHERE o2.status != 'cancelled'
                  AND COALESCE(pr2.captured_amount, 0::numeric(10, 2)) != o2.total_amount
            ) AS discrepancy_count,
            (
                SELECT COUNT(*)
                FROM orders o3
                WHERE o3.status NOT IN ('delivered', 'cancelled')
                  AND o3.sla_deadline < :now
            ) AS delayed_orders_count,
            (
                SELECT COUNT(*) FROM inventory WHERE quantity <= reorder_level
            ) AS low_stock_count,
            (
                SELECT COUNT(*) FROM inventory WHERE quantity = 0
            ) AS out_of_stock_count,
            (
                SELECT COUNT(*) FROM manual_reviews WHERE status = 'proposed'
            ) AS pending_reviews_count
        FROM day_orders
        """
    ).bindparams(
        bindparam("day_start", type_=DateTime(timezone=True)),
        bindparam("day_end", type_=DateTime(timezone=True)),
        bindparam("now", type_=DateTime(timezone=True)),
    )

    kpi_row = (
        (
            await session.execute(
                kpi_stmt,
                {"day_start": day_start, "day_end": day_end, "now": now},
            )
        )
        .mappings()
        .one()
    )

    channel_stmt = text(
        """
        SELECT
            channel,
            COUNT(*) AS order_count,
            COALESCE(SUM(total_amount), 0::numeric(10, 2)) AS revenue
        FROM orders
        WHERE created_at >= :day_start
          AND created_at < :day_end
          AND status != 'cancelled'
        GROUP BY channel
        """
    ).bindparams(
        bindparam("day_start", type_=DateTime(timezone=True)),
        bindparam("day_end", type_=DateTime(timezone=True)),
    )
    channel_rows = {
        row["channel"]: row
        for row in (
            await session.execute(channel_stmt, {"day_start": day_start, "day_end": day_end})
        ).mappings()
    }

    breakdown = [
        ChannelBreakdownItem(
            channel=ch,  # type: ignore[arg-type]
            order_count=int(channel_rows[ch]["order_count"]) if ch in channel_rows else 0,
            revenue=(
                Decimal(channel_rows[ch]["revenue"]) if ch in channel_rows else Decimal("0.00")
            ),
        )
        for ch in ORDER_CHANNELS
    ]

    return DailyOpsSummary(
        target_date=effective_date,
        order_volume=int(kpi_row["order_volume"]),
        cancelled_orders=int(kpi_row["cancelled_orders"]),
        gross_revenue=Decimal(kpi_row["gross_revenue"]),
        captured_revenue=Decimal(kpi_row["captured_revenue"]),
        discrepancy_count=int(kpi_row["discrepancy_count"]),
        today_discrepancy_count=int(kpi_row["today_discrepancy_count"]),
        delayed_orders_count=int(kpi_row["delayed_orders_count"]),
        low_stock_count=int(kpi_row["low_stock_count"]),
        out_of_stock_count=int(kpi_row["out_of_stock_count"]),
        pending_reviews_count=int(kpi_row["pending_reviews_count"]),
        channel_breakdown=breakdown,
    )


async def fetch_daily_trends(
    session: AsyncSession,
    days: int = 14,
) -> DailyTrendsResult:
    """
    Zero-filled daily series (UTC) for the last `days` days, excluding cancelled orders.
    `generate_series` guarantees one row per day even when a day has no orders,
    so charts never silently skip dates.
    """
    window = max(1, min(int(days), 90))
    today = datetime.now(UTC).date()
    since = datetime.combine(today - timedelta(days=window - 1), time.min, tzinfo=UTC)

    stmt = text(
        """
        WITH days AS (
            SELECT generate_series(
                CAST(:today AS date) - (:window - 1),
                CAST(:today AS date),
                interval '1 day'
            )::date AS day
        ),
        payment_rollup AS (
            SELECT
                order_id,
                COALESCE(SUM(amount) FILTER (WHERE status = 'captured'), 0::numeric(10, 2))
                    AS captured_amount
            FROM payments
            GROUP BY order_id
        ),
        window_orders AS (
            SELECT
                (o.created_at AT TIME ZONE 'UTC')::date AS day,
                o.channel,
                o.total_amount,
                COALESCE(pr.captured_amount, 0::numeric(10, 2)) AS captured_amount
            FROM orders o
            LEFT JOIN payment_rollup pr ON pr.order_id = o.id
            WHERE o.created_at >= :since
              AND o.status != 'cancelled'
        )
        SELECT
            d.day,
            COUNT(wo.day) AS order_count,
            COALESCE(SUM(wo.total_amount), 0::numeric(10, 2)) AS revenue,
            COALESCE(SUM(wo.captured_amount), 0::numeric(10, 2)) AS captured_revenue,
            COALESCE(SUM(wo.total_amount) FILTER (WHERE wo.channel = 'noon'), 0::numeric(10, 2))
                AS noon_revenue,
            COALESCE(SUM(wo.total_amount) FILTER (WHERE wo.channel = 'amazon'), 0::numeric(10, 2))
                AS amazon_revenue,
            COALESCE(
                SUM(wo.total_amount) FILTER (WHERE wo.channel = 'website'), 0::numeric(10, 2)
            ) AS website_revenue,
            COUNT(wo.day) FILTER (WHERE wo.captured_amount != wo.total_amount)
                AS discrepancy_count
        FROM days d
        LEFT JOIN window_orders wo ON wo.day = d.day
        GROUP BY d.day
        ORDER BY d.day ASC
        """
    ).bindparams(
        bindparam("today", type_=Date),
        bindparam("window", type_=Integer),
        bindparam("since", type_=DateTime(timezone=True)),
    )

    rows = (
        (await session.execute(stmt, {"today": today, "window": window, "since": since}))
        .mappings()
        .all()
    )

    return DailyTrendsResult(
        days=window,
        points=[
            DailyTrendPoint(
                day=row["day"],
                order_count=int(row["order_count"]),
                revenue=Decimal(row["revenue"]),
                captured_revenue=Decimal(row["captured_revenue"]),
                noon_revenue=Decimal(row["noon_revenue"]),
                amazon_revenue=Decimal(row["amazon_revenue"]),
                website_revenue=Decimal(row["website_revenue"]),
                discrepancy_count=int(row["discrepancy_count"]),
            )
            for row in rows
        ],
    )


async def fetch_payment_discrepancies_with_total(
    session: AsyncSession,
    channel: str | None = None,
    days: int | None = None,
    limit: int | None = None,
) -> tuple[list[PaymentDiscrepancyItem], int]:
    row_limit = clamp_limit(limit)
    since: datetime | None = None
    if days is not None and days > 0:
        since = datetime.now(UTC) - timedelta(days=days)

    stmt = text(
        """
        WITH payment_rollup AS (
            SELECT
                p.order_id,
                COALESCE(SUM(p.amount) FILTER (WHERE p.status = 'captured'), 0::numeric(10, 2))
                    AS captured_amount,
                COUNT(p.id) FILTER (WHERE p.status = 'captured') AS captured_payments_count,
                COUNT(p.id) FILTER (WHERE p.status = 'failed') AS failed_payments_count,
                COALESCE(
                    ARRAY_AGG(DISTINCT p.method ORDER BY p.method)
                        FILTER (WHERE p.method IS NOT NULL),
                    ARRAY[]::text[]
                ) AS payment_methods
            FROM payments p
            GROUP BY p.order_id
        )
        SELECT
            o.id AS order_id,
            o.channel,
            o.customer_name,
            o.customer_city,
            o.status AS order_status,
            o.total_amount AS order_total,
            COALESCE(pr.captured_amount, 0::numeric(10, 2)) AS captured_amount,
            (COALESCE(pr.captured_amount, 0::numeric(10, 2)) - o.total_amount) AS delta_amount,
            COALESCE(pr.captured_payments_count, 0) AS captured_payments_count,
            COALESCE(pr.failed_payments_count, 0) AS failed_payments_count,
            COALESCE(pr.payment_methods, ARRAY[]::text[]) AS payment_methods,
            EXISTS (
                SELECT 1
                FROM manual_reviews mr
                WHERE mr.order_id = o.id
                  AND mr.status IN ('proposed', 'approved')
            ) AS has_active_review,
            o.created_at,
            COUNT(*) OVER() AS total_matching_count
        FROM orders o
        LEFT JOIN payment_rollup pr ON pr.order_id = o.id
        WHERE o.status != 'cancelled'
          AND COALESCE(pr.captured_amount, 0::numeric(10, 2)) != o.total_amount
          AND (:channel IS NULL OR o.channel = :channel)
          AND (:since IS NULL OR o.created_at >= :since)
        ORDER BY
            ABS(COALESCE(pr.captured_amount, 0::numeric(10, 2)) - o.total_amount) DESC,
            o.created_at DESC
        LIMIT :row_limit
        """
    ).bindparams(
        bindparam("channel", type_=Text),
        bindparam("since", type_=DateTime(timezone=True)),
        bindparam("row_limit", type_=Integer),
    )

    rows = (
        (
            await session.execute(
                stmt,
                {"channel": channel, "since": since, "row_limit": row_limit},
            )
        )
        .mappings()
        .all()
    )

    total_count = int(rows[0]["total_matching_count"]) if rows else 0

    results: list[PaymentDiscrepancyItem] = []
    for row in rows:
        order_total = Decimal(row["order_total"])
        captured_amount = Decimal(row["captured_amount"])
        dtype = classify_discrepancy(order_total, captured_amount)
        assert dtype is not None
        results.append(
            PaymentDiscrepancyItem(
                order_id=int(row["order_id"]),
                channel=row["channel"],
                customer_name=row["customer_name"],
                customer_city=row["customer_city"],
                order_status=row["order_status"],
                order_total=order_total,
                captured_amount=captured_amount,
                delta_amount=Decimal(row["delta_amount"]),
                captured_payments_count=int(row["captured_payments_count"]),
                failed_payments_count=int(row["failed_payments_count"]),
                payment_methods=list(row["payment_methods"]),
                discrepancy_type=dtype,
                has_active_review=bool(row["has_active_review"]),
                created_at=row["created_at"],
            )
        )
    return results, total_count


async def fetch_payment_discrepancies(
    session: AsyncSession,
    channel: str | None = None,
    days: int | None = None,
    limit: int | None = None,
) -> list[PaymentDiscrepancyItem]:
    items, _ = await fetch_payment_discrepancies_with_total(
        session,
        channel=channel,
        days=days,
        limit=limit,
    )
    return items


async def fetch_delayed_orders(
    session: AsyncSession,
    channel: str | None = None,
    min_hours_overdue: float = 0.0,
    group_by_reason: bool = True,
    limit: int | None = None,
) -> DelayedOrdersResult:
    row_limit = clamp_limit(limit)
    now = datetime.now(UTC)
    effective_min_hours = max(0.0, float(min_hours_overdue))

    orders_stmt = text(
        """
        SELECT
            o.id AS order_id,
            o.channel,
            o.customer_name,
            o.customer_city,
            o.status,
            o.total_amount,
            COALESCE(o.delay_reason, 'unspecified') AS delay_reason,
            o.sla_deadline,
            ROUND((EXTRACT(EPOCH FROM (:now - o.sla_deadline)) / 3600.0)::numeric, 1)
                AS hours_overdue,
            EXISTS (
                SELECT 1
                FROM manual_reviews mr
                WHERE mr.order_id = o.id
                  AND mr.status IN ('proposed', 'approved')
            ) AS has_active_review,
            o.created_at
        FROM orders o
        WHERE o.status NOT IN ('delivered', 'cancelled')
          AND o.sla_deadline < :now
          AND (EXTRACT(EPOCH FROM (:now - o.sla_deadline)) / 3600.0) >= :min_hours
          AND (:channel IS NULL OR o.channel = :channel)
        ORDER BY o.sla_deadline ASC
        LIMIT :row_limit
        """
    ).bindparams(
        bindparam("now", type_=DateTime(timezone=True)),
        bindparam("min_hours", type_=Float),
        bindparam("channel", type_=Text),
        bindparam("row_limit", type_=Integer),
    )

    count_and_reasons_stmt = text(
        """
        SELECT
            COALESCE(o.delay_reason, 'unspecified') AS delay_reason,
            COUNT(*) AS delayed_count,
            ROUND(AVG(EXTRACT(EPOCH FROM (:now - o.sla_deadline)) / 3600.0)::numeric, 1)
                AS avg_hours_overdue,
            ROUND(MAX(EXTRACT(EPOCH FROM (:now - o.sla_deadline)) / 3600.0)::numeric, 1)
                AS max_hours_overdue,
            ARRAY_AGG(DISTINCT o.channel ORDER BY o.channel) AS affected_channels
        FROM orders o
        WHERE o.status NOT IN ('delivered', 'cancelled')
          AND o.sla_deadline < :now
          AND (EXTRACT(EPOCH FROM (:now - o.sla_deadline)) / 3600.0) >= :min_hours
          AND (:channel IS NULL OR o.channel = :channel)
        GROUP BY COALESCE(o.delay_reason, 'unspecified')
        ORDER BY delayed_count DESC, max_hours_overdue DESC
        """
    ).bindparams(
        bindparam("now", type_=DateTime(timezone=True)),
        bindparam("min_hours", type_=Float),
        bindparam("channel", type_=Text),
    )

    params = {
        "now": now,
        "min_hours": effective_min_hours,
        "channel": channel,
        "row_limit": row_limit,
    }

    order_rows = (await session.execute(orders_stmt, params)).mappings().all()
    reason_rows = (
        (
            await session.execute(
                count_and_reasons_stmt,
                {"now": now, "min_hours": effective_min_hours, "channel": channel},
            )
        )
        .mappings()
        .all()
    )

    total_delayed = sum(int(r["delayed_count"]) for r in reason_rows)
    buckets = (
        [
            DelayReasonBucket(
                delay_reason=r["delay_reason"],
                delayed_count=int(r["delayed_count"]),
                avg_hours_overdue=float(r["avg_hours_overdue"]),
                max_hours_overdue=float(r["max_hours_overdue"]),
                affected_channels=list(r["affected_channels"]),
            )
            for r in reason_rows
        ]
        if group_by_reason
        else []
    )

    items = [
        DelayedOrderItem(
            order_id=int(row["order_id"]),
            channel=row["channel"],
            customer_name=row["customer_name"],
            customer_city=row["customer_city"],
            status=row["status"],
            total_amount=Decimal(row["total_amount"]),
            delay_reason=row["delay_reason"],
            sla_deadline=row["sla_deadline"],
            hours_overdue=float(row["hours_overdue"]),
            has_active_review=bool(row["has_active_review"]),
            created_at=row["created_at"],
        )
        for row in order_rows
    ]

    return DelayedOrdersResult(
        total_delayed=total_delayed,
        reason_breakdown=buckets,
        orders=items,
    )


async def fetch_low_stock_items_with_total(
    session: AsyncSession,
    category: str | None = None,
    low_stock_only: bool = True,
    limit: int | None = None,
) -> tuple[list[LowStockItem], int]:
    row_limit = clamp_limit(limit)
    now = datetime.now(UTC)
    clean_category = category.strip() if category and category.strip() else None

    stmt = text(
        """
        WITH delayed_sku_impact AS (
            SELECT
                oi.product_id,
                COUNT(DISTINCT o.id) AS impacted_delayed_orders
            FROM order_items oi
            JOIN orders o ON o.id = oi.order_id
            WHERE o.status NOT IN ('delivered', 'cancelled')
              AND o.sla_deadline < :now
            GROUP BY oi.product_id
        )
        SELECT
            i.id,
            i.sku,
            i.name,
            i.category,
            i.quantity,
            i.reorder_level,
            GREATEST(i.reorder_level - i.quantity, 0) AS shortage_units,
            (i.quantity = 0) AS is_out_of_stock,
            i.cost,
            COALESCE(dsi.impacted_delayed_orders, 0) AS impacted_delayed_orders,
            COUNT(*) OVER() AS total_matching_count
        FROM inventory i
        LEFT JOIN delayed_sku_impact dsi ON dsi.product_id = i.id
        WHERE (NOT :low_stock_only OR i.quantity <= i.reorder_level)
          AND (:category IS NULL OR i.category ILIKE '%' || :category || '%')
        ORDER BY
            (i.quantity <= i.reorder_level) DESC,
            i.quantity ASC,
            (i.reorder_level - i.quantity) DESC,
            i.sku ASC
        LIMIT :row_limit
        """
    ).bindparams(
        bindparam("now", type_=DateTime(timezone=True)),
        bindparam("low_stock_only", type_=Boolean),
        bindparam("category", type_=Text),
        bindparam("row_limit", type_=Integer),
    )

    rows = (
        (
            await session.execute(
                stmt,
                {
                    "now": now,
                    "low_stock_only": low_stock_only,
                    "category": clean_category,
                    "row_limit": row_limit,
                },
            )
        )
        .mappings()
        .all()
    )

    total_count = int(rows[0]["total_matching_count"]) if rows else 0

    items = [
        LowStockItem(
            id=int(row["id"]),
            sku=row["sku"],
            name=row["name"],
            category=row["category"],
            quantity=int(row["quantity"]),
            reorder_level=int(row["reorder_level"]),
            shortage_units=int(row["shortage_units"]),
            is_out_of_stock=bool(row["is_out_of_stock"]),
            cost=Decimal(row["cost"]),
            impacted_delayed_orders=int(row["impacted_delayed_orders"]),
        )
        for row in rows
    ]
    return items, total_count


async def fetch_low_stock_items(
    session: AsyncSession,
    category: str | None = None,
    low_stock_only: bool = True,
    limit: int | None = None,
) -> list[LowStockItem]:
    items, _ = await fetch_low_stock_items_with_total(
        session,
        category=category,
        low_stock_only=low_stock_only,
        limit=limit,
    )
    return items


async def fetch_orders_list(
    session: AsyncSession,
    channel: str | None = None,
    status: str | None = None,
    search: str | None = None,
    limit: int | None = None,
) -> list[OrderSummaryItem]:
    row_limit = clamp_limit(limit)
    now = datetime.now(UTC)
    clean_search = search.strip().lstrip("#") if search and search.strip() else None

    stmt = text(
        """
        WITH payment_rollup AS (
            SELECT
                order_id,
                COALESCE(SUM(amount) FILTER (WHERE status = 'captured'), 0::numeric(10, 2))
                    AS captured_amount
            FROM payments
            GROUP BY order_id
        ),
        latest_review AS (
            SELECT DISTINCT ON (order_id)
                order_id,
                status AS review_status
            FROM manual_reviews
            ORDER BY
                order_id,
                (status = 'proposed') DESC,
                created_at DESC
        )
        SELECT
            o.id,
            o.channel,
            o.customer_name,
            o.customer_city,
            o.total_amount,
            COALESCE(pr.captured_amount, 0::numeric(10, 2)) AS captured_amount,
            o.status,
            o.delay_reason,
            o.sla_deadline,
            (
                o.status NOT IN ('delivered', 'cancelled') AND o.sla_deadline < :now
            ) AS is_overdue,
            (
                o.status != 'cancelled'
                AND COALESCE(pr.captured_amount, 0::numeric(10, 2)) != o.total_amount
            ) AS has_discrepancy,
            lr.review_status,
            o.created_at
        FROM orders o
        LEFT JOIN payment_rollup pr ON pr.order_id = o.id
        LEFT JOIN latest_review lr ON lr.order_id = o.id
        WHERE (:channel IS NULL OR o.channel = :channel)
          AND (:status IS NULL OR o.status = :status)
          AND (
              :search IS NULL
              OR CAST(o.id AS text) LIKE '%' || :search || '%'
              OR o.customer_name ILIKE '%' || :search || '%'
              OR o.customer_city ILIKE '%' || :search || '%'
          )
        ORDER BY o.created_at DESC, o.id DESC
        LIMIT :row_limit
        """
    ).bindparams(
        bindparam("now", type_=DateTime(timezone=True)),
        bindparam("channel", type_=Text),
        bindparam("status", type_=Text),
        bindparam("search", type_=Text),
        bindparam("row_limit", type_=Integer),
    )

    rows = (
        (
            await session.execute(
                stmt,
                {
                    "now": now,
                    "channel": channel,
                    "status": status,
                    "search": clean_search,
                    "row_limit": row_limit,
                },
            )
        )
        .mappings()
        .all()
    )

    return [
        OrderSummaryItem(
            id=int(row["id"]),
            channel=row["channel"],
            customer_name=row["customer_name"],
            customer_city=row["customer_city"],
            total_amount=Decimal(row["total_amount"]),
            captured_amount=Decimal(row["captured_amount"]),
            status=row["status"],
            delay_reason=row["delay_reason"],
            sla_deadline=row["sla_deadline"],
            is_overdue=bool(row["is_overdue"]),
            has_discrepancy=bool(row["has_discrepancy"]),
            review_status=row["review_status"],
            created_at=row["created_at"],
        )
        for row in rows
    ]


async def fetch_order_forensics(
    session: AsyncSession,
    order_id: int,
) -> OrderForensicsDetail:
    now = datetime.now(UTC)

    order_row = (
        (
            await session.execute(
                text(
                    """
                SELECT
                    id,
                    channel,
                    customer_name,
                    customer_city,
                    status,
                    total_amount,
                    delay_reason,
                    sla_deadline,
                    created_at
                FROM orders
                WHERE id = :order_id
                """
                ),
                {"order_id": order_id},
            )
        )
        .mappings()
        .first()
    )

    if order_row is None:
        raise NotFoundError(f"Order #{order_id} was not found.")

    item_rows = (
        (
            await session.execute(
                text(
                    """
                SELECT
                    oi.id,
                    oi.product_id,
                    i.sku,
                    i.name AS product_name,
                    i.category,
                    oi.quantity,
                    oi.unit_price,
                    (oi.quantity * oi.unit_price)::numeric(10, 2) AS line_total,
                    i.quantity AS current_stock,
                    i.reorder_level
                FROM order_items oi
                JOIN inventory i ON i.id = oi.product_id
                WHERE oi.order_id = :order_id
                ORDER BY oi.id ASC
                """
                ),
                {"order_id": order_id},
            )
        )
        .mappings()
        .all()
    )

    payment_rows = (
        (
            await session.execute(
                text(
                    """
                SELECT id, amount, status, method, created_at
                FROM payments
                WHERE order_id = :order_id
                ORDER BY created_at ASC, id ASC
                """
                ),
                {"order_id": order_id},
            )
        )
        .mappings()
        .all()
    )

    review_rows = (
        (
            await session.execute(
                text(
                    """
                SELECT id, order_id, reason, status, created_at, resolved_at
                FROM manual_reviews
                WHERE order_id = :order_id
                ORDER BY created_at DESC, id DESC
                """
                ),
                {"order_id": order_id},
            )
        )
        .mappings()
        .all()
    )

    total_amount = Decimal(order_row["total_amount"])
    captured_amount = sum(
        (Decimal(p["amount"]) for p in payment_rows if p["status"] == "captured"),
        Decimal("0.00"),
    )
    delta_amount = captured_amount - total_amount
    discrepancy_type = (
        None
        if order_row["status"] == "cancelled"
        else classify_discrepancy(total_amount, captured_amount)
    )

    sla_deadline: datetime = order_row["sla_deadline"]
    is_overdue = order_row["status"] not in ("delivered", "cancelled") and sla_deadline < now
    hours_overdue = round((now - sla_deadline).total_seconds() / 3600.0, 1) if is_overdue else 0.0

    return OrderForensicsDetail(
        id=int(order_row["id"]),
        channel=order_row["channel"],
        customer_name=order_row["customer_name"],
        customer_city=order_row["customer_city"],
        status=order_row["status"],
        total_amount=total_amount,
        captured_amount=captured_amount,
        delta_amount=delta_amount,
        discrepancy_type=discrepancy_type,
        delay_reason=order_row["delay_reason"],
        sla_deadline=sla_deadline,
        is_overdue=is_overdue,
        hours_overdue=hours_overdue,
        created_at=order_row["created_at"],
        items=[
            OrderLineItemDetail(
                id=int(r["id"]),
                product_id=int(r["product_id"]),
                sku=r["sku"],
                product_name=r["product_name"],
                category=r["category"],
                quantity=int(r["quantity"]),
                unit_price=Decimal(r["unit_price"]),
                line_total=Decimal(r["line_total"]),
                current_stock=int(r["current_stock"]),
                reorder_level=int(r["reorder_level"]),
            )
            for r in item_rows
        ],
        payments=[
            PaymentRecordDetail(
                id=int(p["id"]),
                amount=Decimal(p["amount"]),
                status=p["status"],
                method=p["method"],
                created_at=p["created_at"],
            )
            for p in payment_rows
        ],
        reviews=[
            ManualReviewRead(
                id=int(mr["id"]),
                order_id=int(mr["order_id"]),
                order_channel=order_row["channel"],
                customer_name=order_row["customer_name"],
                order_total=total_amount,
                reason=mr["reason"],
                status=mr["status"],
                created_at=mr["created_at"],
                resolved_at=mr["resolved_at"],
            )
            for mr in review_rows
        ],
    )
