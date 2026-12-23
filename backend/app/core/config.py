from decimal import Decimal
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Central configuration for the TradeSync AI backend."""

    app_name: str = "TradeSync AI"
    app_version: str = "0.2.0"

    environment: Literal[
        "development",
        "testing",
        "production",
    ] = "development"

    debug: bool = False

    api_v1_prefix: str = "/api/v1"

    # Persistence. PostgreSQL is supported through psycopg; SQLite is the
    # zero-configuration local fallback used for quick PoC runs and tests.
    database_url: str = "sqlite+pysqlite:///./tradesync.db"
    auto_create_tables: bool = True

    # Authentication / JWT
    jwt_secret_key: str = "change-me-in-production-use-a-long-random-secret"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 480
    bootstrap_admin_email: str | None = None
    bootstrap_admin_password: str | None = None
    bootstrap_admin_name: str = "TradeSync Admin"

    # Frontend origin(s) for browser API calls
    cors_origins: list[str] = ["http://localhost:5173"]

    # Document ingestion / extraction
    document_storage_dir: Path = Path("storage/documents")
    max_upload_size_mb: int = 10
    extraction_ocr_enabled: bool = True
    extraction_ocr_language: str = "eng"
    extraction_min_pdf_text_chars: int = 40
    extraction_nlp_enabled: bool = True

    # Matching engine tolerances and thresholds
    matching_price_tolerance_pct: Decimal = Decimal("0.1")
    matching_quantity_tolerance_units: Decimal = Decimal("0")
    matching_settlement_tolerance_days: int = 0
    matching_trade_date_tolerance_days: int = 0
    matching_reference_fuzzy_threshold: int = 90
    matching_counterparty_fuzzy_threshold: int = 90
    matching_min_candidate_score: float = 0.55
    matching_engine_version: str = "1.0.0"

    # Risk scoring (transparent rule-based model)
    risk_high_threshold: int = 70
    risk_critical_threshold: int = 85
    require_dual_approval: bool = True

    # Google Gemini LLM explanations. Leave GEMINI_API_KEY empty to use the
    # deterministic explainability fallback without calling any external API.
    gemini_api_key: str | None = None
    gemini_model: str = "gemini-2.0-flash"
    gemini_timeout_seconds: float = 20.0

    # Static indicative FX rates to USD used for exposure reporting.
    fx_rates: dict[str, Decimal] = {
        "USD": Decimal("1"),
        "EUR": Decimal("1.08"),
        "GBP": Decimal("1.27"),
        "JPY": Decimal("0.0067"),
        "CHF": Decimal("1.12"),
    }

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return the cached application configuration."""
    return Settings()
