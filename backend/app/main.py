from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.router import api_router
from app.core.config import get_settings
from app.core.database import AsyncSessionLocal, engine, get_readonly_db
from app.core.exceptions import AppError
from scripts.seed import seed_database

settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    # Auto-seed once on fresh cloud databases (e.g. first Render + Supabase boot)
    async with AsyncSessionLocal() as session:
        order_count = (await session.execute(text("SELECT COUNT(*) FROM orders"))).scalar_one()
    if order_count == 0:
        await seed_database(dispose_engine=False)
    yield
    await engine.dispose()


app = FastAPI(
    title="AI Operations Copilot API",
    version="0.1.0",
    description="Deterministic SQL Operations Command Center & Human-in-the-Loop Copilot Backend",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(AppError)
async def handle_app_error(_: Request, exc: AppError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.message},
    )


@app.api_route("/api/health", methods=["GET", "HEAD"], tags=["System"])
async def health_check(
    session: Annotated[AsyncSession, Depends(get_readonly_db)],
) -> dict[str, str]:
    await session.execute(text("SELECT 1"))
    return {"status": "ok", "database": "connected"}


app.include_router(api_router)
