from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, PlainSerializer

Money = Annotated[
    Decimal,
    PlainSerializer(
        lambda v: float(Decimal(v).quantize(Decimal("0.01"))),
        return_type=float,
        when_used="json",
    ),
]

ReviewStatusType = Literal["proposed", "approved", "rejected"]


class ManualReviewProposeRequest(BaseModel):
    order_id: int = Field(..., ge=1, description="Target order ID to flag for manual review")
    reason: str = Field(
        ...,
        min_length=5,
        max_length=500,
        description="Clear operational reason explaining why this order needs human review",
    )


class ManualReviewRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    order_id: int
    order_channel: str | None = None
    customer_name: str | None = None
    order_total: Money | None = None
    reason: str
    status: ReviewStatusType
    created_at: datetime
    resolved_at: datetime | None = None


class ManualReviewProposalResult(BaseModel):
    review: ManualReviewRead
    already_existed: bool
