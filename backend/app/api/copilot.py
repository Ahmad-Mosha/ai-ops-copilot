from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.copilot.orchestrator import list_audit_logs, run_copilot_turn
from app.core.database import get_readonly_db
from app.core.rate_limit import copilot_rate_limiter
from app.schemas.copilot import (
    CopilotAskRequest,
    CopilotAskResponse,
    CopilotAuditLogRead,
)

ReadOnlyDB = Annotated[AsyncSession, Depends(get_readonly_db)]

router = APIRouter(prefix="/copilot", tags=["AI Operations Copilot"])


@router.post("/ask", response_model=CopilotAskResponse)
async def ask_copilot(
    payload: CopilotAskRequest,
    request: Request,
) -> CopilotAskResponse:
    copilot_rate_limiter.check(request)
    return await run_copilot_turn(
        question=payload.question,
        previous_interaction_id=payload.previous_interaction_id,
    )


@router.get("/audit-logs", response_model=list[CopilotAuditLogRead])
async def get_copilot_audit_logs(
    session: ReadOnlyDB,
    limit: Annotated[int, Query(ge=1, le=100)] = 25,
) -> list[CopilotAuditLogRead]:
    return await list_audit_logs(session, limit=limit)
