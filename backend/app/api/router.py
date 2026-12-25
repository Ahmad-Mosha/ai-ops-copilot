from fastapi import APIRouter

from app.api.copilot import router as copilot_router
from app.api.ops import router as ops_router
from app.api.reviews import router as reviews_router

api_router = APIRouter(prefix="/api")
api_router.include_router(ops_router)
api_router.include_router(reviews_router)
api_router.include_router(copilot_router)
