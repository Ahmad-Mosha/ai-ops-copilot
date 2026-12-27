from collections.abc import AsyncIterator

import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from app.core.database import engine
from app.core.rate_limit import copilot_rate_limiter, review_write_rate_limiter
from app.main import app


@pytest_asyncio.fixture(autouse=True)
async def reset_runtime_state_between_tests() -> AsyncIterator[None]:
    copilot_rate_limiter.reset()
    review_write_rate_limiter.reset()
    yield
    copilot_rate_limiter.reset()
    review_write_rate_limiter.reset()
    await engine.dispose()


@pytest_asyncio.fixture
async def client() -> AsyncIterator[AsyncClient]:
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as ac:
        yield ac
