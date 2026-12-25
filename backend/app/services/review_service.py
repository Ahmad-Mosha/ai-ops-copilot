from datetime import UTC, datetime
from decimal import Decimal
from typing import Literal

from sqlalchemy import Integer, Text, bindparam, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ConflictError, NotFoundError
from app.models import ManualReview, Order
from app.schemas.review import ManualReviewProposalResult, ManualReviewRead
from app.services.ops_queries import clamp_limit


def _to_review_read(review: ManualReview, order: Order) -> ManualReviewRead:
    return ManualReviewRead(
        id=review.id,
        order_id=review.order_id,
        order_channel=order.channel,
        customer_name=order.customer_name,
        order_total=Decimal(order.total_amount),
        reason=review.reason,
        status=review.status,  # type: ignore[arg-type]
        created_at=review.created_at,
        resolved_at=review.resolved_at,
    )


async def list_reviews(
    session: AsyncSession,
    status: str | None = None,
    limit: int | None = None,
) -> list[ManualReviewRead]:
    row_limit = clamp_limit(limit)

    stmt = text(
        """
        SELECT
            mr.id,
            mr.order_id,
            o.channel AS order_channel,
            o.customer_name,
            o.total_amount AS order_total,
            mr.reason,
            mr.status,
            mr.created_at,
            mr.resolved_at
        FROM manual_reviews mr
        JOIN orders o ON o.id = mr.order_id
        WHERE (:status IS NULL OR mr.status = :status)
        ORDER BY
            (mr.status = 'proposed') DESC,
            mr.created_at DESC,
            mr.id DESC
        LIMIT :row_limit
        """
    ).bindparams(
        bindparam("status", type_=Text),
        bindparam("row_limit", type_=Integer),
    )

    rows = (
        (await session.execute(stmt, {"status": status, "row_limit": row_limit})).mappings().all()
    )

    return [
        ManualReviewRead(
            id=int(row["id"]),
            order_id=int(row["order_id"]),
            order_channel=row["order_channel"],
            customer_name=row["customer_name"],
            order_total=Decimal(row["order_total"]),
            reason=row["reason"],
            status=row["status"],
            created_at=row["created_at"],
            resolved_at=row["resolved_at"],
        )
        for row in rows
    ]


async def propose_review(
    session: AsyncSession,
    order_id: int,
    reason: str,
) -> ManualReviewProposalResult:
    """
    Create a `proposed` manual review without approving it (Human-in-the-loop).
    Locks the target Order row first so concurrent proposals for the same order
    serialize cleanly and return the existing `proposed` ticket idempotently.
    """
    clean_reason = reason.strip()

    order = (
        await session.execute(select(Order).where(Order.id == order_id).with_for_update())
    ).scalar_one_or_none()

    if order is None:
        raise NotFoundError(f"Order #{order_id} was not found.")

    existing = (
        await session.execute(
            select(ManualReview).where(
                ManualReview.order_id == order_id,
                ManualReview.status == "proposed",
            )
        )
    ).scalar_one_or_none()

    if existing is not None:
        await session.commit()
        return ManualReviewProposalResult(
            review=_to_review_read(existing, order),
            already_existed=True,
        )

    review = ManualReview(
        order_id=order_id,
        reason=clean_reason,
        status="proposed",
        resolved_at=None,
    )
    session.add(review)
    await session.commit()
    await session.refresh(review)

    return ManualReviewProposalResult(
        review=_to_review_read(review, order),
        already_existed=False,
    )


async def resolve_review(
    session: AsyncSession,
    review_id: int,
    target_status: Literal["approved", "rejected"],
) -> ManualReviewRead:
    """
    Explicit human operator sign-off (`proposed` -> `approved` | `rejected`).
    Uses row-level `FOR UPDATE` locking to prevent double-transitions.
    """
    review = (
        await session.execute(
            select(ManualReview).where(ManualReview.id == review_id).with_for_update()
        )
    ).scalar_one_or_none()

    if review is None:
        raise NotFoundError(f"Manual review #{review_id} was not found.")

    if review.status != "proposed":
        raise ConflictError(
            f"Manual review #{review_id} is already '{review.status}' and cannot be modified."
        )

    order = (await session.execute(select(Order).where(Order.id == review.order_id))).scalar_one()

    review.status = target_status
    review.resolved_at = datetime.now(UTC)
    await session.commit()

    return _to_review_read(review, order)
