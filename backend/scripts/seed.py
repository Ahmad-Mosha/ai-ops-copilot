"""
Deterministic, idempotent seed script for AI Operations Copilot.

Creates:
- 25 multi-category inventory SKUs (including 6 low-stock / stockout items)
- 184 multi-channel orders across `noon`, `amazon`, and `website`
  * 138 healthy baseline orders
  * 8 duplicate-captured card orders (2x captured payments)
  * 7 underpaid partial-capture orders
  * 7 unpaid / unremitted orders (including 0-payment rows & failed captures)
  * 6 cleanly cancelled + refunded orders
  * 18 SLA-breached delayed orders linked to realistic delay_reasons & stockout SKUs
- 5 sample manual_reviews (proposed, approved, rejected)
- 2 sample copilot_audit_logs
"""

import asyncio
import random
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import text

from app.core.database import AsyncSessionLocal, engine
from app.models import (
    CopilotAuditLog,
    InventoryItem,
    ManualReview,
    Order,
    OrderItem,
    Payment,
)


@dataclass(frozen=True)
class SkuBlueprint:
    sku: str
    name: str
    category: str
    quantity: int
    reorder_level: int
    cost: Decimal
    retail_price: Decimal


SKU_CATALOG: list[SkuBlueprint] = [
    # --- 6 Low-Stock / Out-of-Stock SKUs (quantity <= reorder_level) ---
    SkuBlueprint(
        "SKU-ELC-001",
        "Anker Prime 20000mAh 200W Power Bank",
        "Electronics",
        0,
        15,
        Decimal("245.00"),
        Decimal("399.00"),
    ),
    SkuBlueprint(
        "SKU-HOM-002",
        "De'Longhi Dedica Arte Espresso Machine",
        "Home & Kitchen",
        0,
        8,
        Decimal("680.00"),
        Decimal("999.00"),
    ),
    SkuBlueprint(
        "SKU-ELC-004",
        "Sony WH-1000XM5 Wireless Headphones",
        "Electronics",
        4,
        10,
        Decimal("890.00"),
        Decimal("1299.00"),
    ),
    SkuBlueprint(
        "SKU-BTY-001",
        "Dyson Airwrap Multi-Styler Complete",
        "Beauty & Personal Care",
        3,
        8,
        Decimal("1450.00"),
        Decimal("2199.00"),
    ),
    SkuBlueprint(
        "SKU-ACC-002",
        "Apple MagSafe FineWoven Wallet Black",
        "Accessories",
        9,
        12,
        Decimal("140.00"),
        Decimal("249.00"),
    ),
    SkuBlueprint(
        "SKU-HOM-005",
        "Philips Essential Airfryer XL 6.2L",
        "Home & Kitchen",
        10,
        10,
        Decimal("340.00"),
        Decimal("549.00"),
    ),
    # --- 19 Healthy Stock SKUs ---
    SkuBlueprint(
        "SKU-ELC-002",
        "Apple AirPods Pro (2nd Gen, USB-C)",
        "Electronics",
        64,
        20,
        Decimal("670.00"),
        Decimal("949.00"),
    ),
    SkuBlueprint(
        "SKU-ELC-003",
        "Logitech MX Master 3S Wireless Mouse",
        "Electronics",
        48,
        15,
        Decimal("260.00"),
        Decimal("429.00"),
    ),
    SkuBlueprint(
        "SKU-ELC-005",
        "Samsung T7 Shield 2TB Portable SSD",
        "Electronics",
        52,
        12,
        Decimal("410.00"),
        Decimal("649.00"),
    ),
    SkuBlueprint(
        "SKU-ELC-006",
        "Keychron K2 Pro Mechanical Keyboard",
        "Electronics",
        35,
        10,
        Decimal("290.00"),
        Decimal("469.00"),
    ),
    SkuBlueprint(
        "SKU-ELC-007",
        "Kindle Paperwhite 16GB Signature Edition",
        "Electronics",
        41,
        12,
        Decimal("430.00"),
        Decimal("679.00"),
    ),
    SkuBlueprint(
        "SKU-HOM-001",
        "Nespresso Vertuo Next Coffee Maker",
        "Home & Kitchen",
        38,
        10,
        Decimal("420.00"),
        Decimal("699.00"),
    ),
    SkuBlueprint(
        "SKU-HOM-003",
        "Roborock Q8 Max Robot Vacuum Cleaner",
        "Home & Kitchen",
        24,
        8,
        Decimal("1120.00"),
        Decimal("1699.00"),
    ),
    SkuBlueprint(
        "SKU-HOM-004",
        "Nutribullet Pro 900W High-Speed Blender",
        "Home & Kitchen",
        57,
        15,
        Decimal("215.00"),
        Decimal("369.00"),
    ),
    SkuBlueprint(
        "SKU-HOM-006",
        "Le Creuset Signature Cast Iron Dutch Oven",
        "Home & Kitchen",
        19,
        6,
        Decimal("780.00"),
        Decimal("1249.00"),
    ),
    SkuBlueprint(
        "SKU-HOM-007",
        "Xiaomi Smart Air Purifier 4 Pro",
        "Home & Kitchen",
        33,
        10,
        Decimal("540.00"),
        Decimal("849.00"),
    ),
    SkuBlueprint(
        "SKU-BTY-002",
        "La Roche-Posay Anthelios UVmune 400 Set",
        "Beauty & Personal Care",
        112,
        25,
        Decimal("95.00"),
        Decimal("179.00"),
    ),
    SkuBlueprint(
        "SKU-BTY-003",
        "Foreo Luna 4 Facial Cleansing Massager",
        "Beauty & Personal Care",
        29,
        10,
        Decimal("460.00"),
        Decimal("749.00"),
    ),
    SkuBlueprint(
        "SKU-BTY-004",
        "Olaplex Salon Hair Repair Kit (No. 3, 4, 5)",
        "Beauty & Personal Care",
        74,
        20,
        Decimal("190.00"),
        Decimal("329.00"),
    ),
    SkuBlueprint(
        "SKU-BTY-005",
        "Dior Sauvage Eau de Parfum 100ml",
        "Beauty & Personal Care",
        44,
        12,
        Decimal("360.00"),
        Decimal("579.00"),
    ),
    SkuBlueprint(
        "SKU-BTY-006",
        "Braun Series 9 Pro+ Electric Shaver",
        "Beauty & Personal Care",
        26,
        8,
        Decimal("710.00"),
        Decimal("1149.00"),
    ),
    SkuBlueprint(
        "SKU-ACC-001",
        "Bellroy Transit Workpack 20L Charcoal",
        "Accessories",
        39,
        10,
        Decimal("390.00"),
        Decimal("649.00"),
    ),
    SkuBlueprint(
        "SKU-ACC-003",
        "Peak Design Tech Pouch Black",
        "Accessories",
        53,
        12,
        Decimal("135.00"),
        Decimal("239.00"),
    ),
    SkuBlueprint(
        "SKU-ACC-004",
        "Stanley Quencher H2.0 Tumbler 40oz",
        "Accessories",
        88,
        20,
        Decimal("105.00"),
        Decimal("189.00"),
    ),
    SkuBlueprint(
        "SKU-ACC-005",
        "Nomad Base One Max 3-in-1 MagSafe Charger",
        "Accessories",
        31,
        10,
        Decimal("320.00"),
        Decimal("529.00"),
    ),
]

CUSTOMERS: list[tuple[str, str]] = [
    ("Tariq Al-Mansoor", "Riyadh"),
    ("Nourhan El-Sayed", "Cairo"),
    ("Omar Al-Harbi", "Jeddah"),
    ("Salma Mostafa", "Alexandria"),
    ("Khaled Al-Qahtani", "Riyadh"),
    ("Layla Haddad", "Dubai"),
    ("Youssef Ibrahim", "Cairo"),
    ("Reem Al-Otaibi", "Dammam"),
    ("Faisal Al-Ghamdi", "Jeddah"),
    ("Mariam Al-Suwaidi", "Abu Dhabi"),
    ("Karim Hassan", "Cairo"),
    ("Dana Al-Mutairi", "Riyadh"),
    ("Ziad Mansour", "Dubai"),
    ("Huda Al-Shammari", "Riyadh"),
    ("Amr Abdelrahman", "Alexandria"),
    ("Lina Al-Zahrani", "Jeddah"),
    ("Sami Al-Dosari", "Dammam"),
    ("Nadia Khoury", "Dubai"),
    ("Hassan El-Gohary", "Cairo"),
    ("Maha Al-Subaie", "Riyadh"),
]


def _money(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _pick_items(
    rng: random.Random,
    inventory_rows: list[tuple[InventoryItem, SkuBlueprint]],
    forced_sku: str | None = None,
) -> tuple[list[OrderItem], Decimal]:
    chosen: list[tuple[InventoryItem, SkuBlueprint]] = []
    if forced_sku is not None:
        forced = next(pair for pair in inventory_rows if pair[1].sku == forced_sku)
        chosen.append(forced)
        extra_count = rng.choice([0, 1])
        pool = [pair for pair in inventory_rows if pair[1].sku != forced_sku]
        chosen.extend(rng.sample(pool, k=extra_count))
    else:
        # Pick 1 to 3 items from healthy SKUs most of the time
        healthy_pool = [pair for pair in inventory_rows if pair[0].quantity > 0]
        chosen.extend(rng.sample(healthy_pool, k=rng.choices([1, 2, 3], weights=[50, 35, 15])[0]))

    items: list[OrderItem] = []
    total = Decimal("0.00")
    for inv_item, bp in chosen:
        qty = rng.choices([1, 2, 3], weights=[72, 22, 6])[0]
        line_price = _money(bp.retail_price)
        items.append(
            OrderItem(
                product=inv_item,
                quantity=qty,
                unit_price=line_price,
            )
        )
        total += line_price * qty

    return items, _money(total)


async def seed_database(*, dispose_engine: bool = True) -> None:
    rng = random.Random(42)
    now = datetime.now(UTC).replace(microsecond=0)
    today_start = now.replace(hour=0, minute=0, second=0)

    def recent_timestamp(is_today: bool, min_days_ago: int = 1, max_days_ago: int = 13) -> datetime:
        if is_today:
            elapsed_seconds = int((now - today_start).total_seconds())
            if elapsed_seconds <= 1:
                return today_start
            offset = rng.randint(0, elapsed_seconds - 1)
            return today_start + timedelta(seconds=offset)
        days_back = rng.randint(min_days_ago, max_days_ago)
        day_start = today_start - timedelta(days=days_back)
        return day_start + timedelta(seconds=rng.randint(0, 86399))

    async with AsyncSessionLocal() as session:
        async with session.begin():
            await session.execute(
                text(
                    "TRUNCATE TABLE copilot_audit_logs, manual_reviews, payments, "
                    "order_items, orders, inventory RESTART IDENTITY CASCADE"
                )
            )
            await session.execute(text("ALTER SEQUENCE orders_id_seq RESTART WITH 1001"))

            # 1. Insert 25 Inventory SKUs
            inventory_pairs: list[tuple[InventoryItem, SkuBlueprint]] = []
            for bp in SKU_CATALOG:
                inv = InventoryItem(
                    sku=bp.sku,
                    name=bp.name,
                    category=bp.category,
                    quantity=bp.quantity,
                    reorder_level=bp.reorder_level,
                    cost=bp.cost,
                )
                session.add(inv)
                inventory_pairs.append((inv, bp))
            await session.flush()

            all_orders: list[Order] = []
            duplicate_orders: list[Order] = []
            underpaid_orders: list[Order] = []
            unpaid_orders: list[Order] = []
            delayed_orders: list[Order] = []

            channels = ["noon", "amazon", "website"]

            # -----------------------------------------------------------------
            # A. 138 Healthy Baseline Orders (24 today + 114 over past 13 days)
            # -----------------------------------------------------------------
            for idx in range(138):
                is_today = idx < 24
                created_at = recent_timestamp(is_today=is_today)
                channel = rng.choices(channels, weights=[40, 35, 25])[0]
                customer_name, customer_city = rng.choice(CUSTOMERS)
                items, total_amount = _pick_items(rng, inventory_pairs)

                if is_today:
                    status = rng.choices(
                        ["pending", "processing", "shipped", "delivered"],
                        weights=[15, 45, 25, 15],
                    )[0]
                    sla_deadline = now + timedelta(hours=rng.randint(48, 96))
                else:
                    status = rng.choices(["delivered", "shipped"], weights=[88, 12])[0]
                    sla_deadline = (
                        created_at + timedelta(hours=36)
                        if status == "delivered"
                        else now + timedelta(hours=rng.randint(48, 96))
                    )

                # Healthy in-flight orders use prepaid card; delivered orders mix card & settled COD
                method = (
                    "card" if status != "delivered" else rng.choices(["card", "cod"], [65, 35])[0]
                )

                order = Order(
                    channel=channel,
                    customer_name=customer_name,
                    customer_city=customer_city,
                    total_amount=total_amount,
                    status=status,
                    delay_reason=None,
                    sla_deadline=sla_deadline,
                    created_at=created_at,
                    items=items,
                )

                # 10% of healthy card orders had an initial failed card attempt before clean capture
                if method == "card" and idx % 10 == 0:
                    order.payments.append(
                        Payment(
                            amount=total_amount,
                            status="failed",
                            method="card",
                            created_at=min(now, created_at + timedelta(seconds=8)),
                        )
                    )

                order.payments.append(
                    Payment(
                        amount=total_amount,
                        status="captured",
                        method=method,
                        created_at=min(
                            now,
                            created_at + timedelta(minutes=2 if method == "card" else 180),
                        ),
                    )
                )
                session.add(order)
                all_orders.append(order)

            # -----------------------------------------------------------------
            # B. 8 Duplicate Card Capture Orders (3 today + 5 recent)
            # -----------------------------------------------------------------
            dup_channels = [
                "noon",
                "noon",
                "website",
                "noon",
                "amazon",
                "website",
                "noon",
                "amazon",
            ]
            for idx, channel in enumerate(dup_channels):
                is_today = idx < 3
                created_at = recent_timestamp(is_today=is_today, min_days_ago=1, max_days_ago=6)
                customer_name, customer_city = rng.choice(CUSTOMERS)
                items, total_amount = _pick_items(rng, inventory_pairs)
                status = "processing" if is_today else rng.choice(["shipped", "delivered"])
                sla_deadline = (
                    now + timedelta(hours=72)
                    if status != "delivered"
                    else created_at + timedelta(hours=36)
                )

                order = Order(
                    channel=channel,
                    customer_name=customer_name,
                    customer_city=customer_city,
                    total_amount=total_amount,
                    status=status,
                    delay_reason=None,
                    sla_deadline=sla_deadline,
                    created_at=created_at,
                    items=items,
                    payments=[
                        Payment(
                            amount=total_amount,
                            status="captured",
                            method="card",
                            created_at=min(now, created_at + timedelta(seconds=12)),
                        ),
                        Payment(
                            amount=total_amount,
                            status="captured",
                            method="card",
                            created_at=min(now, created_at + timedelta(seconds=47)),
                        ),
                    ],
                )
                session.add(order)
                duplicate_orders.append(order)
                all_orders.append(order)

            # -----------------------------------------------------------------
            # C. 7 Underpaid Partial-Capture Orders (2 today + 5 recent)
            # -----------------------------------------------------------------
            underpaid_ratios = [
                Decimal("0.60"),
                Decimal("0.75"),
                Decimal("0.50"),
                Decimal("0.80"),
                Decimal("0.70"),
                Decimal("0.65"),
                Decimal("0.85"),
            ]
            for idx, ratio in enumerate(underpaid_ratios):
                is_today = idx < 2
                created_at = recent_timestamp(is_today=is_today, min_days_ago=1, max_days_ago=6)
                channel = ["website", "noon", "amazon", "website", "noon", "website", "amazon"][idx]
                customer_name, customer_city = rng.choice(CUSTOMERS)
                items, total_amount = _pick_items(rng, inventory_pairs)
                captured_amount = _money(total_amount * ratio)
                status = "processing" if is_today else rng.choice(["shipped", "delivered"])

                order = Order(
                    channel=channel,
                    customer_name=customer_name,
                    customer_city=customer_city,
                    total_amount=total_amount,
                    status=status,
                    delay_reason=None,
                    sla_deadline=now + timedelta(hours=72),
                    created_at=created_at,
                    items=items,
                    payments=[
                        Payment(
                            amount=captured_amount,
                            status="captured",
                            method="card",
                            created_at=min(now, created_at + timedelta(seconds=20)),
                        )
                    ],
                )
                session.add(order)
                underpaid_orders.append(order)
                all_orders.append(order)

            # -----------------------------------------------------------------
            # D. 7 Unpaid / Unremitted Orders (2 today + 5 recent)
            #    - 2 card orders with ZERO payment rows (tests LEFT JOIN + COALESCE)
            #    - 2 shipped card orders with only 'failed' payment rows
            #    - 3 delivered COD orders where courier remittance is stuck 'pending'
            # -----------------------------------------------------------------
            for idx in range(7):
                is_today = idx < 2
                created_at = recent_timestamp(is_today=is_today, min_days_ago=1, max_days_ago=5)
                channel = ["noon", "website", "amazon", "noon", "noon", "amazon", "website"][idx]
                customer_name, customer_city = rng.choice(CUSTOMERS)
                items, total_amount = _pick_items(rng, inventory_pairs)

                if idx < 2:
                    # Zero payment rows attached despite active processing/shipped order
                    status = "processing" if is_today else "shipped"
                    payments: list[Payment] = []
                elif idx < 4:
                    status = "shipped"
                    payments = [
                        Payment(
                            amount=total_amount,
                            status="failed",
                            method="card",
                            created_at=min(now, created_at + timedelta(seconds=15)),
                        )
                    ]
                else:
                    status = "delivered"
                    payments = [
                        Payment(
                            amount=total_amount,
                            status="pending",
                            method="cod",
                            created_at=min(now, created_at + timedelta(minutes=5)),
                        )
                    ]

                order = Order(
                    channel=channel,
                    customer_name=customer_name,
                    customer_city=customer_city,
                    total_amount=total_amount,
                    status=status,
                    delay_reason=None,
                    sla_deadline=now + timedelta(hours=72)
                    if status != "delivered"
                    else created_at + timedelta(hours=24),
                    created_at=created_at,
                    items=items,
                    payments=payments,
                )
                session.add(order)
                unpaid_orders.append(order)
                all_orders.append(order)

            # -----------------------------------------------------------------
            # E. 6 Cleanly Cancelled + Refunded Orders (should NOT flag discrepancy)
            # -----------------------------------------------------------------
            for idx in range(6):
                created_at = recent_timestamp(is_today=(idx == 0), min_days_ago=1, max_days_ago=10)
                channel = channels[idx % 3]
                customer_name, customer_city = rng.choice(CUSTOMERS)
                items, total_amount = _pick_items(rng, inventory_pairs)

                order = Order(
                    channel=channel,
                    customer_name=customer_name,
                    customer_city=customer_city,
                    total_amount=total_amount,
                    status="cancelled",
                    delay_reason=None,
                    sla_deadline=created_at + timedelta(hours=24),
                    created_at=created_at,
                    items=items,
                    payments=[
                        Payment(
                            amount=total_amount,
                            status="refunded",
                            method="card",
                            created_at=min(now, created_at + timedelta(minutes=35)),
                        )
                    ],
                )
                session.add(order)
                all_orders.append(order)

            # -----------------------------------------------------------------
            # F. 18 SLA-Breached Delayed Orders (sla_deadline < now)
            #    Connected operational narrative:
            #    - 7 `warehouse_stockout` (mostly `noon`, containing 0-stock SKUs!)
            #    - 5 `carrier_backlog`
            #    - 3 `customs_hold`
            #    - 3 `address_verification`
            # -----------------------------------------------------------------
            delay_plan: list[tuple[str, str, str | None, int]] = [
                ("warehouse_stockout", "noon", "SKU-ELC-001", 28),
                ("warehouse_stockout", "noon", "SKU-ELC-001", 22),
                ("warehouse_stockout", "noon", "SKU-HOM-002", 19),
                ("warehouse_stockout", "noon", "SKU-HOM-002", 15),
                ("warehouse_stockout", "website", "SKU-ELC-001", 11),
                ("warehouse_stockout", "amazon", "SKU-HOM-002", 8),
                ("warehouse_stockout", "noon", "SKU-ELC-001", 5),
                ("carrier_backlog", "amazon", None, 42),
                ("carrier_backlog", "amazon", None, 31),
                ("carrier_backlog", "noon", None, 24),
                ("carrier_backlog", "amazon", None, 14),
                ("carrier_backlog", "website", None, 6),
                ("customs_hold", "amazon", None, 52),
                ("customs_hold", "website", None, 37),
                ("customs_hold", "amazon", None, 18),
                ("address_verification", "website", None, 26),
                ("address_verification", "noon", None, 12),
                ("address_verification", "website", None, 4),
            ]

            for reason, channel, forced_sku, hours_overdue in delay_plan:
                # Short-overdue orders placed earlier today when >= 8h into the UTC day
                is_today = hours_overdue <= 6 and (now - today_start) >= timedelta(hours=8)
                sla_deadline = now - timedelta(hours=hours_overdue)
                created_at = (
                    sla_deadline - timedelta(hours=2)
                    if is_today
                    else sla_deadline - timedelta(hours=rng.randint(18, 30))
                )
                customer_name, customer_city = rng.choice(CUSTOMERS)
                items, total_amount = _pick_items(rng, inventory_pairs, forced_sku=forced_sku)
                status = "processing" if reason == "warehouse_stockout" else "shipped"

                order = Order(
                    channel=channel,
                    customer_name=customer_name,
                    customer_city=customer_city,
                    total_amount=total_amount,
                    status=status,
                    delay_reason=reason,
                    sla_deadline=sla_deadline,
                    created_at=created_at,
                    items=items,
                    payments=[
                        Payment(
                            amount=total_amount,
                            status="captured",
                            method="card",
                            created_at=created_at + timedelta(minutes=1),
                        )
                    ],
                )
                session.add(order)
                delayed_orders.append(order)
                all_orders.append(order)

            await session.flush()

            # -----------------------------------------------------------------
            # G. 5 Sample Manual Reviews (leaving remaining anomalies unflagged
            #    so the AI Copilot can investigate & propose fresh reviews)
            # -----------------------------------------------------------------
            reviews = [
                ManualReview(
                    order_id=duplicate_orders[0].id,
                    reason=(
                        f"Duplicate card capture detected: 2 captured payments of "
                        f"{duplicate_orders[0].total_amount} on {duplicate_orders[0].channel}."
                    ),
                    status="proposed",
                    created_at=max(duplicate_orders[0].created_at, now - timedelta(minutes=42)),
                    resolved_at=None,
                ),
                ManualReview(
                    order_id=delayed_orders[0].id,
                    reason=(
                        "Order overdue by 28h on noon due to warehouse_stockout "
                        "(SKU-ELC-001 out of stock)."
                    ),
                    status="proposed",
                    created_at=now - timedelta(minutes=19),
                    resolved_at=None,
                ),
                ManualReview(
                    order_id=duplicate_orders[4].id,
                    reason="Verified duplicate gateway charge; escalated to finance for refund.",
                    status="approved",
                    created_at=now - timedelta(hours=18),
                    resolved_at=now - timedelta(hours=16),
                ),
                ManualReview(
                    order_id=unpaid_orders[2].id,
                    reason="Shipped order with failed card capture; hold requested with carrier.",
                    status="approved",
                    created_at=now - timedelta(hours=26),
                    resolved_at=now - timedelta(hours=25),
                ),
                ManualReview(
                    order_id=delayed_orders[12].id,
                    reason="Customs hold cleared automatically by DHL manifest update.",
                    status="rejected",
                    created_at=now - timedelta(hours=30),
                    resolved_at=now - timedelta(hours=27),
                ),
            ]
            session.add_all(reviews)

            # -----------------------------------------------------------------
            # H. 2 Sample Copilot Audit Logs
            # -----------------------------------------------------------------
            audit_logs = [
                CopilotAuditLog(
                    question="Summarize today's operational health and payment discrepancies.",
                    tools_called=[
                        {
                            "step": 1,
                            "tool": "get_daily_ops_summary",
                            "args": {},
                            "latency_ms": 11,
                            "rows_returned": 1,
                        },
                        {
                            "step": 2,
                            "tool": "get_payment_discrepancies",
                            "args": {"days": 1},
                            "latency_ms": 14,
                            "rows_returned": 7,
                        },
                    ],
                    latency_ms=1140,
                    created_at=now - timedelta(minutes=50),
                ),
                CopilotAuditLog(
                    question="ما هي أكثر أسباب تأخير الطلبات على نون؟",
                    tools_called=[
                        {
                            "step": 1,
                            "tool": "get_delayed_orders",
                            "args": {"channel": "noon", "group_by_reason": True},
                            "latency_ms": 9,
                            "rows_returned": 3,
                        }
                    ],
                    latency_ms=890,
                    created_at=now - timedelta(minutes=25),
                ),
            ]
            session.add_all(audit_logs)

    if dispose_engine:
        await engine.dispose()

    id_span = f"{all_orders[0].id}..{all_orders[-1].id}"
    print(
        f"Seeded successfully:\n"
        f"  - Inventory SKUs:       {len(SKU_CATALOG)} (6 low-stock / 2 at zero stock)\n"
        f"  - Total Orders:         {len(all_orders)} (IDs {id_span})\n"
        f"    * Healthy baseline:   138\n"
        f"    * Duplicate captures: {len(duplicate_orders)}\n"
        f"    * Underpaid orders:   {len(underpaid_orders)}\n"
        f"    * Unpaid/unremitted:  {len(unpaid_orders)}\n"
        f"    * Cancelled/refunded: 6\n"
        f"    * SLA-delayed orders: {len(delayed_orders)}\n"
        f"  - Manual Reviews:       {len(reviews)} (2 proposed, 2 approved, 1 rejected)\n"
        f"  - Copilot Audit Logs:   {len(audit_logs)}"
    )


if __name__ == "__main__":
    asyncio.run(seed_database())
