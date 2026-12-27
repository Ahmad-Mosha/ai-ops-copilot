from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import get_settings

settings = get_settings()


def build_async_connect_args(database_url: str) -> dict[str, object]:
    """Return asyncpg connect_args required for Supabase Supavisor poolers."""
    connect_args: dict[str, object] = {}
    if "pooler.supabase.com" in database_url:
        # Supavisor transaction/session poolers require disabling asyncpg prepared statement cache
        connect_args["statement_cache_size"] = 0
    return connect_args


engine: AsyncEngine = create_async_engine(
    settings.database_url,
    pool_pre_ping=True,
    pool_size=5,
    max_overflow=10,
    connect_args=build_async_connect_args(settings.database_url),
    echo=False,
)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


async def get_db() -> AsyncIterator[AsyncSession]:
    """Read-write session dependency for standard API mutations and review actions."""
    async with AsyncSessionLocal() as session:
        try:
            yield session
        except Exception:
            await session.rollback()
            raise


@asynccontextmanager
async def readonly_session() -> AsyncIterator[AsyncSession]:
    """
    Transaction-scoped read-only AsyncSession with statement_timeout.
    Preferred context manager (`async with readonly_session()`) for internal services and AI tools.
    """
    timeout_ms = int(settings.db_statement_timeout_ms)
    async with AsyncSessionLocal() as session:
        async with session.begin():
            await session.execute(text("SET LOCAL TRANSACTION READ ONLY"))
            await session.execute(text(f"SET LOCAL statement_timeout = '{timeout_ms}ms'"))
            yield session


async def get_readonly_db() -> AsyncIterator[AsyncSession]:
    """FastAPI dependency delegating to `readonly_session()`."""
    async with readonly_session() as session:
        yield session
