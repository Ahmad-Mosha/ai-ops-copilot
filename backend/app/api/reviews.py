from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db, get_readonly_db
from app.schemas.review import (
    ManualReviewProposalResult,
    ManualReviewProposeRequest,
    ManualReviewRead,
    ReviewStatusType,
)
from app.services.review_service import list_reviews, propose_review, resolve_review

ReadOnlyDB = Annotated[AsyncSession, Depends(get_readonly_db)]
WriteDB = Annotated[AsyncSession, Depends(get_db)]

router = APIRouter(prefix="/reviews", tags=["Manual Reviews (Human-in-the-Loop)"])


@router.get("", response_model=list[ManualReviewRead])
async def get_manual_reviews(
    session: ReadOnlyDB,
    review_status: Annotated[ReviewStatusType | None, Query(alias="status")] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> list[ManualReviewRead]:
    return await list_reviews(session, status=review_status, limit=limit)


@router.post(
    "/propose",
    response_model=ManualReviewProposalResult,
    status_code=status.HTTP_201_CREATED,
)
async def create_proposed_review(
    payload: ManualReviewProposeRequest,
    session: WriteDB,
) -> ManualReviewProposalResult:
    return await propose_review(
        session,
        order_id=payload.order_id,
        reason=payload.reason,
    )


@router.post("/{review_id}/approve", response_model=ManualReviewRead)
async def approve_manual_review(
    session: WriteDB,
    review_id: Annotated[int, Path(ge=1)],
) -> ManualReviewRead:
    return await resolve_review(session, review_id=review_id, target_status="approved")


@router.post("/{review_id}/reject", response_model=ManualReviewRead)
async def reject_manual_review(
    session: WriteDB,
    review_id: Annotated[int, Path(ge=1)],
) -> ManualReviewRead:
    return await resolve_review(session, review_id=review_id, target_status="rejected")
