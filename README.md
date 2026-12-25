# AI Operations Copilot

Multi-channel e-commerce **Operations Command Center** (`noon`, `amazon`, `website`) paired with a glass-box **AI Operations Copilot** that queries live PostgreSQL metrics through deterministic backend SQL tools, surfaces full execution traces, and enforces human-in-the-loop approval for operational mutations.

## Core Design Guardrails

- **Zero Hallucinated Metrics:** The LLM never touches PostgreSQL directly and never estimates figures. All operational questions resolve through typed, parameterized SQL tools shared with the Command Center REST API.
- **Database-Enforced Safety:** Monetary columns use `NUMERIC(10, 2)` (`Decimal`), timestamps use `TIMESTAMPTZ` (UTC), and read-only Copilot tools run inside `SET LOCAL TRANSACTION READ ONLY` with `statement_timeout` and clamped `LIMIT` bounds.
- **Human-in-the-Loop Writes:** `propose_manual_review` only creates a `proposed` record; state transitions to `approved` or `rejected` require explicit operator action.
- **No LangChain / No RAG:** Direct `google-genai` SDK integration with an explicit `MAX_STEPS` tool-execution loop and full latency/row audit logging.

## Monorepo Layout

```text
ai-ops-copilot/
├── docker-compose.yml     # PostgreSQL 16 service
├── .env.example           # Environment template
├── backend/               # FastAPI + SQLAlchemy 2.0 Async + Alembic + Pydantic v2
└── frontend/              # Next.js (App Router) + TypeScript + Tailwind CSS
```

## Quickstart (Database & Seed)

```bash
# 1. Start PostgreSQL 16
docker compose up -d

# 2. Set up Python environment
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"

# 3. Run Alembic migrations & seed operational dataset
alembic upgrade head
python -m scripts.seed
```
