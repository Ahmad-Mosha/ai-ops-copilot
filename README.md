# AI Operations Copilot (`OpsCopilot`)

Multi-channel e-commerce **Operations Command Center** (`noon`, `amazon`, `website`) paired with a glass-box **AI Operations Copilot** that answers operational questions in **English & Arabic** using deterministic PostgreSQL tools, exposes full SQL execution traces (`ms` latency + row counts), and enforces human-in-the-loop approval cards for operational mutations.

## Core Engineering Guardrails

- **Zero Hallucinated Metrics:** The LLM never touches PostgreSQL directly and never estimates numbers. Both the Command Center REST endpoints and the AI Copilot tools execute the exact same parameterized SQL query layer.
- **Database-Enforced Safety:** Monetary columns use `NUMERIC(10, 2)` (`Decimal`), timestamps use `TIMESTAMPTZ` (UTC), and read-only Copilot tools run inside `SET LOCAL TRANSACTION READ ONLY` with `statement_timeout = 3000ms` and clamped `LIMIT` bounds.
- **Human-in-the-Loop Writes:** `propose_manual_review` creates a `proposed` review ticket (`SELECT ... FOR UPDATE` + partial unique index idempotency); transitions to `approved` or `rejected` require explicit human sign-off via `POST /api/reviews/{id}/approve` or `/reject`.
- **No LangChain / No RAG:** Direct `google-genai` SDK integration (`gemini-3.5-flash-lite`) with an explicit `MAX_STEPS` multi-step tool loop and immutable `copilot_audit_logs` persistence.

## Tech Stack

- **Backend:** Python 3.12+ · FastAPI · Pydantic v2 · SQLAlchemy 2.0 (`asyncio` + `asyncpg`) · Alembic · PostgreSQL 16 · `google-genai`
- **Frontend:** Next.js (App Router) · TypeScript · Tailwind CSS v4 (`shadcn/ui` aesthetic) · Recharts · Framer Motion · Lucide Icons

## Local Quickstart

```bash
# 1. Start PostgreSQL 16
docker compose up -d

# 2. Configure & seed backend (Port 8000)
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
alembic upgrade head
python -m scripts.seed
uvicorn app.main:app --reload --port 8000

# 3. Start frontend Command Center (Port 3000)
cd ../frontend
npm install
npm run dev
```

Open `http://localhost:3000` for the Operations Command Center & Copilot (`http://localhost:8000/docs` for OpenAPI Swagger UI).
