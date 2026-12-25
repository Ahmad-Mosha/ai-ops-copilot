import json
import time
from functools import lru_cache
from typing import Any

from google import genai
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.copilot.prompts import build_system_instruction, detect_language
from app.copilot.tools import TOOL_DECLARATIONS, execute_copilot_tool
from app.core.config import get_settings
from app.core.database import AsyncSessionLocal
from app.core.exceptions import ServiceUnavailableError, UpstreamAIError
from app.models import CopilotAuditLog
from app.schemas.copilot import CopilotAskResponse, CopilotAuditLogRead, ToolTraceStep
from app.schemas.review import ManualReviewRead
from app.services.ops_queries import clamp_limit

settings = get_settings()


@lru_cache
def get_genai_client() -> genai.Client:
    if not settings.gemini_api_key or settings.gemini_api_key == "your_gemini_api_key_here":
        raise ServiceUnavailableError("GEMINI_API_KEY is not configured. Add a valid key to .env.")
    return genai.Client(api_key=settings.gemini_api_key)


def _extract_answer_text(interaction: Any) -> str:
    direct = getattr(interaction, "output_text", None)
    if isinstance(direct, str) and direct.strip():
        return direct.strip()

    chunks: list[str] = []
    for step in getattr(interaction, "steps", None) or []:
        if getattr(step, "type", None) == "model_output":
            for part in getattr(step, "content", None) or []:
                text_val = getattr(part, "text", None)
                if isinstance(text_val, str) and text_val.strip():
                    chunks.append(text_val.strip())
    return "\n\n".join(chunks).strip()


async def run_copilot_turn(
    question: str,
    previous_interaction_id: str | None = None,
    interactions_api: Any | None = None,
) -> CopilotAskResponse:
    """
    Explicit MAX_STEPS tool-calling loop over the Google Gemini Interactions API.
    - No LangChain, no RAG, no raw SQL generation by the LLM.
    - Executes read tools in read-only transactions with statement_timeout.
    - Collects transparent per-tool traces and proposed human-in-the-loop review cards.
    - Writes an immutable record to `copilot_audit_logs`.
    """
    clean_question = question.strip()
    language = detect_language(clean_question)
    system_instruction = build_system_instruction()
    api = interactions_api if interactions_api is not None else get_genai_client().aio.interactions

    max_steps = settings.copilot_max_steps
    turn_started = time.perf_counter()

    current_input: Any = clean_question
    current_prev_id: str | None = previous_interaction_id
    tool_traces: list[ToolTraceStep] = []
    proposed_by_id: dict[int, ManualReviewRead] = {}
    steps_taken = 0
    interaction: Any = None

    try:
        for step_idx in range(1, max_steps + 1):
            steps_taken = step_idx
            create_kwargs: dict[str, Any] = {
                "model": settings.gemini_model,
                "input": current_input,
                "tools": TOOL_DECLARATIONS,
                "system_instruction": system_instruction,
                "generation_config": {"thinking_level": settings.gemini_thinking_level},
                "timeout": settings.gemini_timeout_seconds,
            }
            if current_prev_id is not None:
                create_kwargs["previous_interaction_id"] = current_prev_id

            interaction = await api.create(**create_kwargs)

            function_calls = [
                s
                for s in (getattr(interaction, "steps", None) or [])
                if getattr(s, "type", None) == "function_call"
            ]
            if not function_calls:
                break

            function_results: list[dict[str, Any]] = []
            for fc in function_calls:
                outcome = await execute_copilot_tool(
                    step_number=step_idx,
                    tool_name=fc.name,
                    raw_arguments=dict(fc.arguments or {}),
                )
                tool_traces.append(outcome.trace)
                if outcome.proposed_review is not None:
                    proposed_by_id[outcome.proposed_review.id] = outcome.proposed_review

                result_block: dict[str, Any] = {
                    "type": "function_result",
                    "name": fc.name,
                    "call_id": fc.id,
                    "result": [{"type": "text", "text": json.dumps(outcome.payload)}],
                }
                if outcome.trace.is_error:
                    result_block["is_error"] = True
                function_results.append(result_block)

            current_input = function_results
            current_prev_id = interaction.id
        else:
            # MAX_STEPS reached while tools were still being called:
            # Run one final tool-free synthesis turn so the operator always gets an answer.
            interaction = await api.create(
                model=settings.gemini_model,
                input=current_input,
                previous_interaction_id=current_prev_id,
                system_instruction=system_instruction,
                generation_config={"thinking_level": settings.gemini_thinking_level},
                timeout=settings.gemini_timeout_seconds,
            )

    except ServiceUnavailableError:
        raise
    except Exception as exc:
        raise UpstreamAIError(f"Gemini Copilot request failed: {exc}") from exc

    total_latency_ms = max(1, round((time.perf_counter() - turn_started) * 1000))
    answer_text = _extract_answer_text(interaction) or (
        "Completed SQL tool execution, but the model returned an empty summary."
    )

    audit_tools_json = [
        {
            "step": t.step,
            "tool": t.tool_name,
            "args": t.arguments,
            "latency_ms": t.latency_ms,
            "rows_returned": t.rows_returned,
            "is_error": t.is_error,
        }
        for t in tool_traces
    ]

    async with AsyncSessionLocal() as session:
        audit_entry = CopilotAuditLog(
            question=clean_question,
            tools_called=audit_tools_json,
            latency_ms=total_latency_ms,
        )
        session.add(audit_entry)
        await session.commit()
        await session.refresh(audit_entry)
        audit_log_id = audit_entry.id

    return CopilotAskResponse(
        answer=answer_text,
        interaction_id=str(getattr(interaction, "id", "")),
        language=language,
        steps_taken=steps_taken,
        total_latency_ms=total_latency_ms,
        tool_traces=tool_traces,
        proposed_reviews=list(proposed_by_id.values()),
        audit_log_id=audit_log_id,
    )


async def list_audit_logs(
    session: AsyncSession,
    limit: int | None = None,
) -> list[CopilotAuditLogRead]:
    row_limit = clamp_limit(limit)
    rows = (
        (
            await session.execute(
                select(CopilotAuditLog)
                .order_by(CopilotAuditLog.created_at.desc(), CopilotAuditLog.id.desc())
                .limit(row_limit)
            )
        )
        .scalars()
        .all()
    )
    return [CopilotAuditLogRead.model_validate(row) for row in rows]
