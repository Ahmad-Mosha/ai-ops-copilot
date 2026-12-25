import json
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Any

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[3]
BACKEND_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(REPO_ROOT / ".env", BACKEND_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = Field(default="development", alias="APP_ENV")
    database_url: str = Field(
        default="postgresql+asyncpg://ops_admin:ops_local_dev_pw@localhost:5432/ai_ops_copilot",
        alias="DATABASE_URL",
    )

    gemini_api_key: str = Field(default="", alias="GEMINI_API_KEY")
    gemini_model: str = Field(default="gemini-3.5-flash-lite", alias="GEMINI_MODEL")
    gemini_thinking_level: str = Field(default="minimal", alias="GEMINI_THINKING_LEVEL")
    gemini_timeout_seconds: float = Field(
        default=60.0, ge=5.0, le=180.0, alias="GEMINI_TIMEOUT_SECONDS"
    )
    copilot_max_steps: int = Field(default=5, ge=1, le=10, alias="COPILOT_MAX_STEPS")

    db_statement_timeout_ms: int = Field(
        default=3000, ge=500, le=30000, alias="DB_STATEMENT_TIMEOUT_MS"
    )
    db_read_tool_default_limit: int = Field(
        default=50, ge=1, le=100, alias="DB_READ_TOOL_DEFAULT_LIMIT"
    )
    db_read_tool_max_limit: int = Field(default=100, ge=1, le=500, alias="DB_READ_TOOL_MAX_LIMIT")

    cors_origins: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: ["http://localhost:3000", "http://127.0.0.1:3000"],
        alias="CORS_ORIGINS",
    )

    @field_validator("database_url", mode="before")
    @classmethod
    def normalize_database_url(cls, value: Any) -> str:
        raw = str(value).strip()
        if raw.startswith("postgres://"):
            return "postgresql+asyncpg://" + raw[len("postgres://") :]
        if raw.startswith("postgresql://"):
            return "postgresql+asyncpg://" + raw[len("postgresql://") :]
        return raw

    @field_validator("cors_origins", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: Any) -> list[str]:
        if isinstance(value, list):
            return [str(item).strip() for item in value if str(item).strip()]
        if isinstance(value, str):
            raw = value.strip()
            if not raw:
                return ["http://localhost:3000", "http://127.0.0.1:3000"]
            if raw.startswith("["):
                parsed = json.loads(raw)
                return [str(item).strip() for item in parsed if str(item).strip()]
            return [item.strip() for item in raw.split(",") if item.strip()]
        return ["http://localhost:3000", "http://127.0.0.1:3000"]


@lru_cache
def get_settings() -> Settings:
    return Settings()
