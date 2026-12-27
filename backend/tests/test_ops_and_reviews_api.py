import asyncio

import pytest
from fastapi import HTTPException
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from starlette.requests import Request

from app.core.database import AsyncSessionLocal, build_async_connect_args, readonly_session
from app.core.rate_limit import SlidingWindowRateLimiter, review_write_rate_limiter
from app.main import app
from app.services.ops_queries import (
    fetch_low_stock_items_with_total,
    fetch_payment_discrepancies_with_total,
)


async def test_health_check(client: AsyncClient) -> None:
    resp = await client.get("/api/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok", "database": "connected"}

    head_resp = await client.head("/api/health")
    assert head_resp.status_code == 200


async def test_daily_ops_summary_metrics(client: AsyncClient) -> None:
    resp = await client.get("/api/ops/summary")
    assert resp.status_code == 200
    data = resp.json()

    assert data["discrepancy_count"] == 22
    assert data["delayed_orders_count"] == 18
    assert data["low_stock_count"] == 6
    assert data["out_of_stock_count"] == 2
    assert data["pending_reviews_count"] == 2
    assert data["order_volume"] >= 24
    assert data["gross_revenue"] > 0
    assert len(data["channel_breakdown"]) == 3


async def test_daily_trends_are_zero_filled_and_consistent(client: AsyncClient) -> None:
    resp = await client.get("/api/ops/trends", params={"days": 14})
    assert resp.status_code == 200
    body = resp.json()
    points = body["points"]

    assert body["days"] == 14
    assert len(points) == 14
    assert points == sorted(points, key=lambda p: p["day"])
    assert sum(p["order_count"] for p in points) <= 178  # 184 seeded - 6 cancelled

    # Channel split must add up to the daily total
    for p in points:
        split = p["noon_revenue"] + p["amazon_revenue"] + p["website_revenue"]
        assert abs(split - p["revenue"]) < 0.01

    # Today's point must agree with the summary endpoint (single source of truth)
    summary = (await client.get("/api/ops/summary")).json()
    assert points[-1]["day"] == summary["target_date"]
    assert points[-1]["order_count"] == summary["order_volume"]
    assert points[-1]["discrepancy_count"] == summary["today_discrepancy_count"]

    bad = await client.get("/api/ops/trends", params={"days": 3})
    assert bad.status_code == 422


async def test_payment_discrepancies_filtering_and_classification(client: AsyncClient) -> None:
    resp = await client.get("/api/ops/payment-discrepancies")
    assert resp.status_code == 200
    items = resp.json()
    assert len(items) == 22

    counts_by_type: dict[str, int] = {}
    for item in items:
        dtype = item["discrepancy_type"]
        counts_by_type[dtype] = counts_by_type.get(dtype, 0) + 1
        assert item["order_status"] != "cancelled"

    assert counts_by_type == {
        "OVERCHARGED_DUPLICATE": 8,
        "UNDERPAID": 7,
        "UNPAID": 7,
    }

    noon_resp = await client.get("/api/ops/payment-discrepancies", params={"channel": "noon"})
    assert noon_resp.status_code == 200
    noon_items = noon_resp.json()
    assert len(noon_items) > 0
    assert all(row["channel"] == "noon" for row in noon_items)


async def test_delayed_orders_and_reason_aggregation(client: AsyncClient) -> None:
    resp = await client.get("/api/ops/delayed-orders")
    assert resp.status_code == 200
    body = resp.json()

    assert body["total_delayed"] == 18
    assert len(body["orders"]) == 18
    reasons = {b["delay_reason"]: b["delayed_count"] for b in body["reason_breakdown"]}
    assert reasons == {
        "warehouse_stockout": 7,
        "carrier_backlog": 5,
        "customs_hold": 3,
        "address_verification": 3,
    }

    severe_resp = await client.get(
        "/api/ops/delayed-orders",
        params={"min_hours_overdue": 20, "group_by_reason": False},
    )
    assert severe_resp.status_code == 200
    severe = severe_resp.json()
    assert severe["reason_breakdown"] == []
    assert all(o["hours_overdue"] >= 20.0 for o in severe["orders"])


async def test_low_stock_inventory_and_stockout_impact(client: AsyncClient) -> None:
    resp = await client.get("/api/ops/inventory", params={"low_stock_only": True})
    assert resp.status_code == 200
    items = resp.json()
    assert len(items) == 6

    by_sku = {item["sku"]: item for item in items}
    assert by_sku["SKU-ELC-001"]["is_out_of_stock"] is True
    assert by_sku["SKU-ELC-001"]["impacted_delayed_orders"] >= 3
    assert by_sku["SKU-HOM-002"]["is_out_of_stock"] is True
    assert by_sku["SKU-HOM-002"]["impacted_delayed_orders"] >= 3

    # Substring category match ("Beauty" -> "Beauty & Personal Care")
    beauty_resp = await client.get(
        "/api/ops/inventory",
        params={"category": "Beauty", "low_stock_only": True},
    )
    assert beauty_resp.status_code == 200
    beauty_items = beauty_resp.json()
    assert len(beauty_items) == 1
    assert beauty_items[0]["sku"] == "SKU-BTY-001"


async def test_window_count_preserves_true_total_when_limited() -> None:
    async with readonly_session() as session:
        disc_items, disc_total = await fetch_payment_discrepancies_with_total(
            session,
            limit=5,
        )
        assert len(disc_items) == 5
        assert disc_total == 22

        stock_items, stock_total = await fetch_low_stock_items_with_total(
            session,
            low_stock_only=True,
            limit=2,
        )
        assert len(stock_items) == 2
        assert stock_total == 6

        empty_items, empty_total = await fetch_low_stock_items_with_total(
            session,
            category="NonExistentCategory",
            low_stock_only=True,
            limit=5,
        )
        assert empty_items == []
        assert empty_total == 0


async def test_orders_list_and_forensics_drawer_endpoint(client: AsyncClient) -> None:
    list_resp = await client.get("/api/ops/orders", params={"search": "#1001", "limit": 5})
    assert list_resp.status_code == 200
    orders = list_resp.json()
    assert any(o["id"] == 1001 for o in orders)

    detail_resp = await client.get("/api/ops/orders/1001")
    assert detail_resp.status_code == 200
    detail = detail_resp.json()
    assert detail["id"] == 1001
    assert len(detail["items"]) >= 1
    assert len(detail["payments"]) >= 1

    missing_resp = await client.get("/api/ops/orders/999999")
    assert missing_resp.status_code == 404


async def test_human_in_the_loop_review_lifecycle(client: AsyncClient) -> None:
    # Pick an order without an existing proposed review (e.g. #1002)
    target_order_id = 1002
    created_review_ids: list[int] = []

    try:
        # 1. Propose review -> creates 'proposed' (not approved!)
        prop_resp = await client.post(
            "/api/reviews/propose",
            json={
                "order_id": target_order_id,
                "reason": "Suspicious payment timing detected during audit.",
            },
        )
        assert prop_resp.status_code == 201
        first = prop_resp.json()
        assert first["already_existed"] is False
        assert first["review"]["status"] == "proposed"
        assert first["review"]["resolved_at"] is None
        review_id = first["review"]["id"]
        created_review_ids.append(review_id)

        # 2. Duplicate proposal for same order is idempotent (returns existing card)
        dup_resp = await client.post(
            "/api/reviews/propose",
            json={
                "order_id": target_order_id,
                "reason": "Second duplicate proposal attempt.",
            },
        )
        assert dup_resp.status_code == 201
        second = dup_resp.json()
        assert second["already_existed"] is True
        assert second["review"]["id"] == review_id

        # 3. Approve review -> transitions to 'approved' and sets resolved_at
        approve_resp = await client.post(f"/api/reviews/{review_id}/approve")
        assert approve_resp.status_code == 200
        approved = approve_resp.json()
        assert approved["status"] == "approved"
        assert approved["resolved_at"] is not None

        # 4. Re-approving or rejecting an already resolved review returns 409 Conflict
        conflict_resp = await client.post(f"/api/reviews/{review_id}/reject")
        assert conflict_resp.status_code == 409

        # 5. Proposing on another order and rejecting works cleanly
        prop2 = await client.post(
            "/api/reviews/propose",
            json={"order_id": 1003, "reason": "Test rejection transition."},
        )
        assert prop2.status_code == 201
        review2_id = prop2.json()["review"]["id"]
        created_review_ids.append(review2_id)

        reject_resp = await client.post(f"/api/reviews/{review2_id}/reject")
        assert reject_resp.status_code == 200
        assert reject_resp.json()["status"] == "rejected"
        assert reject_resp.json()["resolved_at"] is not None

    finally:
        if created_review_ids:
            async with AsyncSessionLocal() as session:
                async with session.begin():
                    await session.execute(
                        text("DELETE FROM manual_reviews WHERE id = ANY(:ids)"),
                        {"ids": created_review_ids},
                    )


async def test_concurrent_double_approval_allows_only_one_winner(client: AsyncClient) -> None:
    created_review_id: int | None = None

    try:
        prop = await client.post(
            "/api/reviews/propose",
            json={
                "order_id": 1004,
                "reason": "Concurrency race check for simultaneous human approval.",
            },
        )
        assert prop.status_code == 201
        created_review_id = prop.json()["review"]["id"]

        transport_a = ASGITransport(app=app)
        transport_b = ASGITransport(app=app)
        async with (
            AsyncClient(transport=transport_a, base_url="http://testserver") as client_a,
            AsyncClient(transport=transport_b, base_url="http://testserver") as client_b,
        ):
            resp_a, resp_b = await asyncio.gather(
                client_a.post(f"/api/reviews/{created_review_id}/approve"),
                client_b.post(f"/api/reviews/{created_review_id}/approve"),
            )

        assert sorted([resp_a.status_code, resp_b.status_code]) == [200, 409]
        winner = resp_a if resp_a.status_code == 200 else resp_b
        assert winner.json()["status"] == "approved"
        assert winner.json()["resolved_at"] is not None

        async with AsyncSessionLocal() as session:
            row = (
                await session.execute(
                    text("SELECT status, resolved_at FROM manual_reviews WHERE id = :id"),
                    {"id": created_review_id},
                )
            ).one()
            assert row.status == "approved"
            assert row.resolved_at is not None

    finally:
        if created_review_id is not None:
            async with AsyncSessionLocal() as session:
                async with session.begin():
                    await session.execute(
                        text("DELETE FROM manual_reviews WHERE id = :id"),
                        {"id": created_review_id},
                    )


async def test_concurrent_duplicate_proposals_create_single_row() -> None:
    created_review_ids: set[int] = set()

    try:
        payload = {
            "order_id": 1006,
            "reason": "Concurrency race check for simultaneous review proposals.",
        }
        transports = [ASGITransport(app=app) for _ in range(3)]
        async with (
            AsyncClient(transport=transports[0], base_url="http://testserver") as c1,
            AsyncClient(transport=transports[1], base_url="http://testserver") as c2,
            AsyncClient(transport=transports[2], base_url="http://testserver") as c3,
        ):
            responses = await asyncio.gather(
                c1.post("/api/reviews/propose", json=payload),
                c2.post("/api/reviews/propose", json=payload),
                c3.post("/api/reviews/propose", json=payload),
            )

        assert all(r.status_code == 201 for r in responses)
        bodies = [r.json() for r in responses]
        created_review_ids = {body["review"]["id"] for body in bodies}
        assert len(created_review_ids) == 1
        assert sum(1 for body in bodies if not body["already_existed"]) == 1
        assert sum(1 for body in bodies if body["already_existed"]) == 2

        async with AsyncSessionLocal() as session:
            count = (
                await session.execute(
                    text(
                        "SELECT COUNT(*) FROM manual_reviews "
                        "WHERE order_id = 1006 AND status = 'proposed'"
                    )
                )
            ).scalar_one()
            assert count == 1

    finally:
        if created_review_ids:
            async with AsyncSessionLocal() as session:
                async with session.begin():
                    await session.execute(
                        text("DELETE FROM manual_reviews WHERE id = ANY(:ids)"),
                        {"ids": list(created_review_ids)},
                    )


def _make_fake_request(xff: str | None = None, client_host: str = "127.0.0.1") -> Request:
    headers: list[tuple[bytes, bytes]] = []
    if xff is not None:
        headers.append((b"x-forwarded-for", xff.encode("latin-1")))
    scope = {
        "type": "http",
        "method": "POST",
        "path": "/api/copilot/ask",
        "headers": headers,
        "client": (client_host, 12345),
    }
    return Request(scope)


async def test_rate_limiter_resists_xff_spoofing_and_enforces_global_cap(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    limiter = SlidingWindowRateLimiter(
        name="Copilot",
        per_ip_max=2,
        per_ip_window_sec=60.0,
        global_max=3,
        global_window_sec=3600.0,
        trusted_proxies=1,
    )

    # Rotating spoofed leftmost XFF entries still maps to proxy-appended rightmost IP 203.0.113.5
    limiter.check(_make_fake_request("1.1.1.1, 203.0.113.5"))
    limiter.check(_make_fake_request("2.2.2.2, 203.0.113.5"))
    with pytest.raises(HTTPException) as exc_info:
        limiter.check(_make_fake_request("3.3.3.3, 203.0.113.5"))
    assert exc_info.value.status_code == 429

    # A different rightmost IP succeeds until global_max (3) is reached, then blocks all IPs
    limiter.check(_make_fake_request("198.51.100.9"))
    with pytest.raises(HTTPException) as global_exc:
        limiter.check(_make_fake_request("198.51.100.10"))
    assert global_exc.value.status_code == 429
    assert "global" in str(global_exc.value.detail).lower()

    # Verify public review write endpoint also enforces rate limiting despite XFF spoofing
    monkeypatch.setattr(review_write_rate_limiter, "per_ip_max", 2)
    payload = {"order_id": 999999, "reason": "Rate-limit enforcement check."}
    r1 = await client.post(
        "/api/reviews/propose",
        json=payload,
        headers={"X-Forwarded-For": "10.0.0.1, 192.0.2.44"},
    )
    r2 = await client.post(
        "/api/reviews/propose",
        json=payload,
        headers={"X-Forwarded-For": "10.0.0.2, 192.0.2.44"},
    )
    r3 = await client.post(
        "/api/reviews/propose",
        json=payload,
        headers={"X-Forwarded-For": "10.0.0.3, 192.0.2.44"},
    )
    assert r1.status_code == 404
    assert r2.status_code == 404
    assert r3.status_code == 429


async def test_seed_timestamps_and_supabase_pooler_connect_args() -> None:
    assert build_async_connect_args("postgresql+asyncpg://u:p@localhost:5432/db") == {}
    assert build_async_connect_args(
        "postgresql+asyncpg://postgres.ref:pw@aws-0-eu-central-1.pooler.supabase.com:5432/postgres"
    ) == {"statement_cache_size": 0}

    async with readonly_session() as session:
        future_orders = (
            await session.execute(text("SELECT COUNT(*) FROM orders WHERE created_at > NOW()"))
        ).scalar_one()
        future_payments = (
            await session.execute(text("SELECT COUNT(*) FROM payments WHERE created_at > NOW()"))
        ).scalar_one()
        impossible_sla = (
            await session.execute(
                text(
                    "SELECT COUNT(*) FROM orders "
                    "WHERE delay_reason IS NOT NULL AND created_at >= sla_deadline"
                )
            )
        ).scalar_one()

    assert future_orders == 0
    assert future_payments == 0
    assert impossible_sla == 0
