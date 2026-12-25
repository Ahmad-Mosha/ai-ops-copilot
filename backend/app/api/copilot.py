import time
from collections import defaultdict, deque
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.copilot.orchestrator import list_audit_logs, run_copilot_turn
from app.core.database import get_readonly_db
from app.schemas.copilot import (
    CopilotAskRequest,
    CopilotAskResponse,
    CopilotAuditLogRead,
)

ReadOnlyDB = Annotated[AsyncSession, Depends(get_readonly_db)]

router = APIRouter(prefix="/copilot", tags=["AI Operations Copilot"])

# Lightweight per-IP rate limit (20 requests / 60s) to protect public Gemini API quota
_RATE_LIMIT_MAX = 20
_RATE_LIMIT_WINDOW_SEC = 60.0
_ip_hits: dict[str, deque[float]] = defaultdict(deque)


def _enforce_rate_limit(request: Request) -> None:
    forwarded = request.headers.get("x-forwarded-for")
    client_ip = (
        forwarded.split(",")[0].strip()
        if forwarded
        else (request.client.host if request.client else "unknown")
    )
    now = time.monotonic()
    bucket = _ip_hits[client_ip]
    while bucket and (now - bucket[0]) > _RATE_LIMIT_WINDOW_SEC:
        bucket.popleft()
    if len(bucket) >= _RATE_LIMIT_MAX:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Rate limit exceeded (20 Copilot requests per minute). Please wait a moment.",
        )
    bucket.append(now)


@router.post("/ask", response_model=CopilotAskResponse)
async def ask_copilot(
    payload: CopilotAskRequest,
    request: Request,
) -> CopilotAskResponse:
    _enforce_rate_limit(request)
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
