from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.review import ManualReviewRead


class CopilotAskRequest(BaseModel):
    question: str = Field(
        ...,
        min_length=2,
        max_length=2000,
        description="Operational question in English or Arabic",
    )
    previous_interaction_id: str | None = Field(
        default=None,
        description="Optional Gemini interaction ID for multi-turn follow-up context",
    )


class ToolTraceStep(BaseModel):
    step: int
    tool_name: str
    arguments: dict[str, Any]
    latency_ms: int
    rows_returned: int
    is_error: bool = False
    error_message: str | None = None
    result_preview: Any = None


class CopilotAskResponse(BaseModel):
    answer: str
    interaction_id: str
    language: str
    steps_taken: int
    total_latency_ms: int
    tool_traces: list[ToolTraceStep]
    proposed_reviews: list[ManualReviewRead]
    audit_log_id: int


class CopilotAuditLogRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    question: str
    tools_called: list[dict[str, Any]]
    latency_ms: int
    created_at: datetime
