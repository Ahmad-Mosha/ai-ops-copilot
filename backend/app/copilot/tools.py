import logging
import time
from dataclasses import dataclass
from datetime import date
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator
from sqlalchemy.exc import SQLAlchemyError

from app.core.database import AsyncSessionLocal, readonly_session
from app.core.exceptions import AppError
from app.schemas.copilot import ToolTraceStep
from app.schemas.ops import ChannelType
from app.schemas.review import ManualReviewRead
from app.services.ops_queries import (
    fetch_daily_ops_summary,
    fetch_delayed_orders,
    fetch_low_stock_items_with_total,
    fetch_payment_discrepancies_with_total,
)
from app.services.review_service import propose_review

# ---------------------------------------------------------------------------
# Gemini Interactions API Function Declarations (Exact 5 Approved Tools)
# ---------------------------------------------------------------------------

TOOL_DECLARATIONS: list[dict[str, Any]] = [
    {
        "type": "function",
        "name": "get_payment_discrepancies",
        "description": (
            "Compares orders.total_amount against SUM(captured payments) on non-cancelled orders "
            "to detect UNPAID, UNDERPAID, or OVERCHARGED_DUPLICATE payment discrepancies."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "channel": {
                    "type": "string",
                    "enum": ["noon", "amazon", "website"],
                    "description": (
                        "Optional sales channel filter ('noon', 'amazon', or 'website')."
                    ),
                },
                "days": {
                    "type": "integer",
                    "description": (
                        "Optional lookback window in days (e.g. 1 for last 24h, 7 for last week)."
                    ),
                },
            },
            "required": [],
        },
    },
    {
        "type": "function",
        "name": "get_delayed_orders",
        "description": (
            "Finds active orders past their sla_deadline and aggregates top delay_reason buckets "
            "alongside overdue hours and channel distribution."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "channel": {
                    "type": "string",
                    "enum": ["noon", "amazon", "website"],
                    "description": (
                        "Optional sales channel filter ('noon', 'amazon', or 'website')."
                    ),
                },
                "min_hours_overdue": {
                    "type": "number",
                    "description": "Optional minimum hours past SLA deadline (default 0).",
                },
                "group_by_reason": {
                    "type": "boolean",
                    "description": (
                        "Whether to include aggregated counts by delay_reason (default true)."
                    ),
                },
            },
            "required": [],
        },
    },
    {
        "type": "function",
        "name": "get_low_stock_items",
        "description": (
            "Finds inventory SKUs where quantity <= reorder_level, including out-of-stock status "
            "and how many currently delayed orders contain each SKU."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "category": {
                    "type": "string",
                    "description": (
                        "Optional product category filter (e.g. 'Electronics', 'Home & Kitchen', "
                        "'Beauty & Personal Care', 'Accessories')."
                    ),
                },
            },
            "required": [],
        },
    },
    {
        "type": "function",
        "name": "get_daily_ops_summary",
        "description": (
            "Returns order volume, gross & captured revenue, payment discrepancy counts, "
            "SLA-delayed order count, low-stock SKU count, pending review count, and per-channel "
            "breakdown for a target date (defaults to today in UTC)."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "date": {
                    "type": "string",
                    "description": "Optional target date in YYYY-MM-DD format (defaults to today).",
                },
            },
            "required": [],
        },
    },
    {
        "type": "function",
        "name": "propose_manual_review",
        "description": (
            "Creates a 'proposed' record in manual_reviews so an interactive Approve / Reject "
            "card appears for human operator sign-off. Does NOT approve or mutate order state."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "order_id": {
                    "type": "integer",
                    "description": "Numeric order ID to flag for manual review (e.g. 1042).",
                },
                "reason": {
                    "type": "string",
                    "description": (
                        "Clear, factual operational reason citing the exact discrepancy or SLA "
                        "breach (5 to 500 characters)."
                    ),
                },
            },
            "required": ["order_id", "reason"],
        },
    },
]


# ---------------------------------------------------------------------------
# Pydantic v2 Argument Validation Models
# ---------------------------------------------------------------------------


class PaymentDiscrepanciesArgs(BaseModel):
    channel: ChannelType | None = None
    days: int | None = Field(default=None, ge=1, le=365)


class DelayedOrdersArgs(BaseModel):
    channel: ChannelType | None = None
    min_hours_overdue: float = Field(default=0.0, ge=0.0)
    group_by_reason: bool = True


class LowStockArgs(BaseModel):
    category: str | None = None


class DailySummaryArgs(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    target_date: date | None = Field(default=None, alias="date")


class ProposeReviewArgs(BaseModel):
    order_id: int = Field(..., ge=1)
    reason: str = Field(..., min_length=5, max_length=500)

    @field_validator("order_id", mode="before")
    @classmethod
    def normalize_order_id(cls, value: Any) -> Any:
        if isinstance(value, str):
            cleaned = value.strip().upper().removeprefix("ORD-").removeprefix("#").strip()
            if cleaned.isdigit():
                return int(cleaned)
        return value


logger = logging.getLogger(__name__)


def _sanitize_db_error(exc: SQLAlchemyError) -> str:
    """
    Convert raw SQLAlchemy/PostgreSQL exceptions into safe, operator-friendly error
    messages so raw SQL statements, table schemas, or driver internals never leak to
    the LLM or HTTP caller.
    """
    candidates = [
        getattr(exc, "orig", None),
        getattr(getattr(exc, "orig", None), "__cause__", None),
        getattr(exc, "__cause__", None),
    ]
    for candidate in candidates:
        if candidate is None:
            continue
        sqlstate = getattr(candidate, "sqlstate", None) or getattr(candidate, "pgcode", None)
        if sqlstate == "57014":
            return (
                "Database query timed out under the read-only statement timeout guardrail. "
                "Please narrow the filters and try again."
            )

    raw_lower = str(exc).lower()
    if (
        "statement timeout" in raw_lower
        or "querycanceled" in raw_lower
        or "canceling statement" in raw_lower
    ):
        return (
            "Database query timed out under the read-only statement timeout guardrail. "
            "Please narrow the filters and try again."
        )

    return "Database query failed while executing this tool. Please try again shortly."


@dataclass
class ToolDispatchOutcome:
    payload: dict[str, Any]
    trace: ToolTraceStep
    proposed_review: ManualReviewRead | None = None


async def execute_copilot_tool(
    step_number: int,
    tool_name: str,
    raw_arguments: dict[str, Any] | None,
) -> ToolDispatchOutcome:
    """
    Validate arguments, execute the SQL tool inside the proper DB transaction
    (read-only with statement_timeout for tools 1-4; row-locked write for tool 5),
    and record exact latency + row count for transparent tool tracing.
    """
    args_dict = dict(raw_arguments or {})
    started = time.perf_counter()

    try:
        if tool_name == "get_payment_discrepancies":
            parsed = PaymentDiscrepanciesArgs.model_validate(args_dict)
            async with readonly_session() as session:
                items, total_count = await fetch_payment_discrepancies_with_total(
                    session,
                    channel=parsed.channel,
                    days=parsed.days,
                )
            dumped = [item.model_dump(mode="json") for item in items]
            truncated = total_count > len(dumped)
            payload: dict[str, Any] = {
                "total_count": total_count,
                "returned_count": len(dumped),
                "truncated": truncated,
                "discrepancies": dumped,
            }
            rows_returned = len(dumped)
            preview: Any = {
                "total_count": total_count,
                "returned_count": len(dumped),
                "truncated": truncated,
                "sample": dumped[:5],
            }
            proposed: ManualReviewRead | None = None

        elif tool_name == "get_delayed_orders":
            parsed_delay = DelayedOrdersArgs.model_validate(args_dict)
            async with readonly_session() as session:
                delay_res = await fetch_delayed_orders(
                    session,
                    channel=parsed_delay.channel,
                    min_hours_overdue=parsed_delay.min_hours_overdue,
                    group_by_reason=parsed_delay.group_by_reason,
                )
            dumped_delay = delay_res.model_dump(mode="json")
            returned_orders = len(delay_res.orders)
            truncated = delay_res.total_delayed > returned_orders
            payload = {
                **dumped_delay,
                "total_count": delay_res.total_delayed,
                "returned_count": returned_orders,
                "truncated": truncated,
            }
            rows_returned = returned_orders
            preview = {
                "total_delayed": delay_res.total_delayed,
                "returned_count": returned_orders,
                "truncated": truncated,
                "reason_breakdown": dumped_delay["reason_breakdown"],
                "sample_orders": dumped_delay["orders"][:5],
            }
            proposed = None

        elif tool_name == "get_low_stock_items":
            parsed_stock = LowStockArgs.model_validate(args_dict)
            async with readonly_session() as session:
                stock_items, total_count = await fetch_low_stock_items_with_total(
                    session,
                    category=parsed_stock.category,
                    low_stock_only=True,
                )
            dumped_stock = [item.model_dump(mode="json") for item in stock_items]
            truncated = total_count > len(dumped_stock)
            payload = {
                "total_count": total_count,
                "returned_count": len(dumped_stock),
                "truncated": truncated,
                "items": dumped_stock,
            }
            rows_returned = len(dumped_stock)
            preview = {
                "total_count": total_count,
                "returned_count": len(dumped_stock),
                "truncated": truncated,
                "items": dumped_stock[:6],
            }
            proposed = None

        elif tool_name == "get_daily_ops_summary":
            parsed_sum = DailySummaryArgs.model_validate(args_dict)
            async with readonly_session() as session:
                summary = await fetch_daily_ops_summary(
                    session,
                    target_date=parsed_sum.target_date,
                )
            payload = summary.model_dump(mode="json")
            rows_returned = 1
            preview = payload
            proposed = None

        elif tool_name == "propose_manual_review":
            parsed_rev = ProposeReviewArgs.model_validate(args_dict)
            async with AsyncSessionLocal() as write_session:
                proposal = await propose_review(
                    write_session,
                    order_id=parsed_rev.order_id,
                    reason=parsed_rev.reason,
                )
            review_json = proposal.review.model_dump(mode="json")
            payload = {
                "status": "proposed_awaiting_human_approval",
                "already_existed": proposal.already_existed,
                "review": review_json,
            }
            rows_returned = 1
            preview = payload
            proposed = proposal.review

        else:
            raise AppError(f"Unknown tool '{tool_name}'.")

        elapsed_ms = max(1, round((time.perf_counter() - started) * 1000))
        trace = ToolTraceStep(
            step=step_number,
            tool_name=tool_name,
            arguments=args_dict,
            latency_ms=elapsed_ms,
            rows_returned=rows_returned,
            is_error=False,
            result_preview=preview,
        )
        return ToolDispatchOutcome(
            payload=payload,
            trace=trace,
            proposed_review=proposed,
        )

    except (ValidationError, AppError) as exc:
        elapsed_ms = max(1, round((time.perf_counter() - started) * 1000))
        err_msg = exc.message if isinstance(exc, AppError) else str(exc)
        err_payload = {"error": err_msg}
        trace = ToolTraceStep(
            step=step_number,
            tool_name=tool_name,
            arguments=args_dict,
            latency_ms=elapsed_ms,
            rows_returned=0,
            is_error=True,
            error_message=err_msg,
            result_preview=err_payload,
        )
        return ToolDispatchOutcome(payload=err_payload, trace=trace, proposed_review=None)

    except SQLAlchemyError as exc:
        elapsed_ms = max(1, round((time.perf_counter() - started) * 1000))
        logger.exception("Database error while executing copilot tool '%s'", tool_name)
        safe_msg = _sanitize_db_error(exc)
        err_payload = {"error": safe_msg}
        trace = ToolTraceStep(
            step=step_number,
            tool_name=tool_name,
            arguments=args_dict,
            latency_ms=elapsed_ms,
            rows_returned=0,
            is_error=True,
            error_message=safe_msg,
            result_preview=err_payload,
        )
        return ToolDispatchOutcome(payload=err_payload, trace=trace, proposed_review=None)
