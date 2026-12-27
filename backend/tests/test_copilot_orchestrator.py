from dataclasses import dataclass, field
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import text

from app.copilot import tools as copilot_tools
from app.copilot.orchestrator import run_copilot_turn
from app.copilot.tools import execute_copilot_tool
from app.core import database as core_database
from app.core.database import AsyncSessionLocal
from app.services import ops_queries


@dataclass
class FakeFunctionCallStep:
    id: str
    name: str
    arguments: dict[str, Any]
    type: str = "function_call"


@dataclass
class FakeInteraction:
    id: str
    steps: list[Any] = field(default_factory=list)
    output_text: str | None = None


class ScriptedInteractionsAPI:
    def __init__(self, responses: list[FakeInteraction]) -> None:
        self._responses = list(responses)
        self.calls: list[dict[str, Any]] = []

    async def create(self, **kwargs: Any) -> FakeInteraction:
        self.calls.append(kwargs)
        return self._responses.pop(0)


async def test_multi_step_tool_chaining_and_audit_logging(client: AsyncClient) -> None:
    created_review_id: int | None = None
    created_audit_id: int | None = None

    scripted = ScriptedInteractionsAPI(
        [
            # Hop 1: Model calls two read-only SQL tools in parallel
            FakeInteraction(
                id="int_step_1",
                steps=[
                    FakeFunctionCallStep(
                        id="call_1",
                        name="get_delayed_orders",
                        arguments={"channel": "noon", "group_by_reason": True},
                    ),
                    FakeFunctionCallStep(
                        id="call_2",
                        name="get_low_stock_items",
                        arguments={"category": "Electronics"},
                    ),
                ],
            ),
            # Hop 2: Model chains into proposing a manual review (even passing "#1005" string)
            FakeInteraction(
                id="int_step_2",
                steps=[
                    FakeFunctionCallStep(
                        id="call_3",
                        name="propose_manual_review",
                        arguments={
                            "order_id": "#1005",
                            "reason": "Escalated during Noon stockout & SLA audit.",
                        },
                    )
                ],
            ),
            # Hop 3: Model produces final operational summary
            FakeInteraction(
                id="int_step_3",
                steps=[],
                output_text=(
                    "Found Noon SLA delays tied to `SKU-ELC-001` (0 stock) and proposed "
                    "review for `#1005` awaiting your approval."
                ),
            ),
        ]
    )

    try:
        response = await run_copilot_turn(
            question="Check Noon delayed orders, Electronics stockouts, and flag #1005.",
            interactions_api=scripted,
        )
        created_audit_id = response.audit_log_id

        assert response.language == "en"
        assert response.interaction_id == "int_step_3"
        assert response.steps_taken == 3
        assert len(response.tool_traces) == 3

        assert response.tool_traces[0].tool_name == "get_delayed_orders"
        assert response.tool_traces[0].rows_returned > 0
        assert response.tool_traces[0].is_error is False

        assert response.tool_traces[1].tool_name == "get_low_stock_items"
        assert response.tool_traces[1].rows_returned == 2

        assert response.tool_traces[2].tool_name == "propose_manual_review"
        assert response.tool_traces[2].is_error is False

        assert len(response.proposed_reviews) == 1
        assert response.proposed_reviews[0].order_id == 1005
        assert response.proposed_reviews[0].status == "proposed"
        created_review_id = response.proposed_reviews[0].id

        # Verify audit log endpoint exposes the recorded turn
        logs_resp = await client.get("/api/copilot/audit-logs", params={"limit": 5})
        assert logs_resp.status_code == 200
        logs = logs_resp.json()
        matching = next(row for row in logs if row["id"] == created_audit_id)
        assert len(matching["tools_called"]) == 3

    finally:
        async with AsyncSessionLocal() as session:
            async with session.begin():
                if created_review_id is not None:
                    await session.execute(
                        text("DELETE FROM manual_reviews WHERE id = :id"),
                        {"id": created_review_id},
                    )
                if created_audit_id is not None:
                    await session.execute(
                        text("DELETE FROM copilot_audit_logs WHERE id = :id"),
                        {"id": created_audit_id},
                    )


async def test_graceful_tool_error_feedback_and_arabic_detection() -> None:
    created_audit_id: int | None = None

    scripted = ScriptedInteractionsAPI(
        [
            FakeInteraction(
                id="ar_hop_1",
                steps=[
                    FakeFunctionCallStep(
                        id="call_bad_order",
                        name="propose_manual_review",
                        arguments={"order_id": 999999, "reason": "فحص طلب غير موجود"},
                    )
                ],
            ),
            FakeInteraction(
                id="ar_hop_2",
                steps=[],
                output_text="الطلب رقم `#999999` غير موجود في قاعدة البيانات.",
            ),
        ]
    )

    try:
        res = await run_copilot_turn(
            question="قم بمراجعة الطلب رقم 999999",
            interactions_api=scripted,
        )
        created_audit_id = res.audit_log_id

        assert res.language == "ar"
        assert len(res.tool_traces) == 1
        assert res.tool_traces[0].is_error is True
        assert "999999" in (res.tool_traces[0].error_message or "")
        assert res.proposed_reviews == []

        # Verify hop 2 received is_error=True in function_result
        second_call_input = scripted.calls[1]["input"]
        assert second_call_input[0]["is_error"] is True

    finally:
        if created_audit_id is not None:
            async with AsyncSessionLocal() as session:
                async with session.begin():
                    await session.execute(
                        text("DELETE FROM copilot_audit_logs WHERE id = :id"),
                        {"id": created_audit_id},
                    )


async def test_copilot_tool_reports_total_count_and_truncated_flag(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(ops_queries.settings, "db_read_tool_default_limit", 5)

    disc_outcome = await execute_copilot_tool(1, "get_payment_discrepancies", {})
    assert disc_outcome.trace.is_error is False
    assert disc_outcome.payload["total_count"] == 22
    assert disc_outcome.payload["returned_count"] == 5
    assert disc_outcome.payload["truncated"] is True
    assert len(disc_outcome.payload["discrepancies"]) == 5

    stock_outcome = await execute_copilot_tool(1, "get_low_stock_items", {})
    assert stock_outcome.trace.is_error is False
    assert stock_outcome.payload["total_count"] == 6
    assert stock_outcome.payload["returned_count"] == 5
    assert stock_outcome.payload["truncated"] is True
    assert len(stock_outcome.payload["items"]) == 5


async def test_statement_timeout_is_caught_sanitized_and_audited(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    created_audit_id: int | None = None
    monkeypatch.setattr(core_database.settings, "db_statement_timeout_ms", 50)

    async def slow_discrepancies_query(session: Any, **_kwargs: Any) -> tuple[list[Any], int]:
        await session.execute(text("SELECT pg_sleep(0.25)"))
        return [], 0

    monkeypatch.setattr(
        copilot_tools,
        "fetch_payment_discrepancies_with_total",
        slow_discrepancies_query,
    )

    scripted = ScriptedInteractionsAPI(
        [
            FakeInteraction(
                id="timeout_hop_1",
                steps=[
                    FakeFunctionCallStep(
                        id="call_timeout",
                        name="get_payment_discrepancies",
                        arguments={"channel": "noon"},
                    )
                ],
            ),
            FakeInteraction(
                id="timeout_hop_2",
                steps=[],
                output_text=(
                    "The payment discrepancies query timed out under our read-only safety limit. "
                    "Try narrowing the channel or lookback window."
                ),
            ),
        ]
    )

    try:
        res = await run_copilot_turn(
            question="Show Noon payment discrepancies",
            interactions_api=scripted,
        )
        created_audit_id = res.audit_log_id

        assert len(res.tool_traces) == 1
        trace = res.tool_traces[0]
        assert trace.is_error is True
        err_lower = (trace.error_message or "").lower()
        assert "timed out" in err_lower
        assert "pg_sleep" not in err_lower
        assert "select" not in err_lower
        assert "pg_sleep" not in str(trace.result_preview).lower()

        # Verify hop 2 received a sanitized error result without raw SQL
        hop2_input = scripted.calls[1]["input"][0]
        assert hop2_input["is_error"] is True
        hop2_text = hop2_input["result"][0]["text"].lower()
        assert "timed out" in hop2_text
        assert "pg_sleep" not in hop2_text

        # Verify audit log was still persisted even though the DB tool timed out
        async with AsyncSessionLocal() as session:
            row = (
                await session.execute(
                    text("SELECT tools_called FROM copilot_audit_logs WHERE id = :id"),
                    {"id": created_audit_id},
                )
            ).one()
            assert len(row.tools_called) == 1
            assert row.tools_called[0]["tool"] == "get_payment_discrepancies"
            assert row.tools_called[0]["is_error"] is True

    finally:
        if created_audit_id is not None:
            async with AsyncSessionLocal() as session:
                async with session.begin():
                    await session.execute(
                        text("DELETE FROM copilot_audit_logs WHERE id = :id"),
                        {"id": created_audit_id},
                    )
