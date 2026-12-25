# AI Operations Copilot (`OpsCopilot`)

A multi-channel e-commerce operations dashboard (`noon`, `amazon`, `website`) paired with a bilingual (English / Arabic) AI Operations Copilot. Operators ask operational questions in plain language, inspect exact SQL tool traces (`ms` latency and rows returned), and approve or reject flagged order reviews before any database write is finalized.

**Live Demo:** https://frontend-iota-eight-66.vercel.app  
**API Docs (Swagger):** https://ai-ops-copilot-s1f6.onrender.com/docs

---

## Screenshots

### Dark Mode — Command Center & Payment Discrepancy Audit (English)
![OpsCopilot Dark Mode](docs/screenshots/dashboard-dark.jpg)

### Light Mode — Arabic Copilot Investigation & Channel Overview
![OpsCopilot Light Mode Arabic](docs/screenshots/dashboard-light-ar.jpg)

---

## Key Engineering Decisions

- **No raw SQL from the LLM, no LangChain, no RAG:** The Copilot runs an explicit `MAX_STEPS` tool-calling loop directly over the `google-genai` SDK (`gemini-3.5-flash-lite`), invoking 5 typed, parameterized backend tools. Every answer returns a full execution trace (tool name, arguments, DB latency in `ms`, rows returned) and logs to `copilot_audit_logs`.
- **Single source of truth between dashboard and AI:** Both the Command Center REST endpoints and the Copilot's read tools call the same SQL query functions (`backend/app/services/ops_queries.py`), so numbers shown in KPI cards and numbers cited by the AI never drift.
- **Database-enforced read-only guardrails:** Read-only endpoints and AI tools use a dedicated `get_readonly_db()` session that executes `SET LOCAL TRANSACTION READ ONLY` and `SET LOCAL statement_timeout = '3000ms'` inside each transaction, with clamped `LIMIT` bounds.
- **Accurate financial reconciliation:** All money columns use `NUMERIC(10, 2)` (`Decimal`, never `FLOAT`). Payments are pre-aggregated per `order_id` in a CTE before `LEFT JOIN`ing `orders`, preventing 1-to-many join fan-out and accurately catching unpaid (`0` rows), underpaid, and duplicate-captured orders.
- **Concurrency-safe Human-in-the-Loop reviews:** `propose_manual_review` only creates a `proposed` ticket (protected by a partial unique index `WHERE status = 'proposed'` for idempotency). State transitions (`POST /api/reviews/{id}/approve` or `/reject`) lock the row with `SELECT ... FOR UPDATE` so concurrent clicks cannot double-resolve a ticket.

---

## Backend Tools

| Tool | Purpose |
| :--- | :--- |
| `get_daily_ops_summary(date?)` | Daily order volume, gross & captured revenue, discrepancies, SLA delays, low-stock count, and channel split |
| `get_payment_discrepancies(channel?, days?)` | Compares `orders.total_amount` against `SUM(captured payments)` to surface duplicate charges, underpaid, and unpaid orders |
| `get_delayed_orders(channel?, min_hours_overdue?, group_by_reason?)` | Finds active orders past `sla_deadline` and groups overdue counts by `delay_reason` |
| `get_low_stock_items(category?)` | Lists SKUs where `quantity <= reorder_level` alongside how many delayed orders each SKU impacts |
| `propose_manual_review(order_id, reason)` | Creates a `proposed` review ticket rendered as an interactive Approve / Reject card in the UI |

---

## Tech Stack

- **Backend:** Python 3.12 · FastAPI · Pydantic v2 · SQLAlchemy 2.0 Async (`asyncpg`) · Alembic · PostgreSQL 16 · `google-genai`
- **Frontend:** Next.js (App Router) · TypeScript · Tailwind CSS · Recharts · Framer Motion
- **Deployment:** Vercel (frontend) · Render (FastAPI) · Supabase (PostgreSQL 16)

---

## How It Was Built

I designed and owned the system architecture, PostgreSQL schema, SQL query guardrails, tool-calling contracts, human-in-the-loop concurrency model, and deployment setup. Since my focus is backend engineering, the Next.js frontend UI was generated with AI assistance against the FastAPI OpenAPI schema and refined iteratively.

---

## Run Locally

```bash
# 1. Start PostgreSQL 16
docker compose up -d

# 2. Configure environment (copy .env.example -> .env and add GEMINI_API_KEY)
cp .env.example .env

# 3. Run migrations, seed 184 realistic orders, and start FastAPI (port 8000)
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
alembic upgrade head
python -m scripts.seed
uvicorn app.main:app --reload --port 8000

# 4. Start Next.js frontend (port 3000)
cd ../frontend
npm install
npm run dev
```

Run backend tests against PostgreSQL:

```bash
cd backend && pytest -v
```
