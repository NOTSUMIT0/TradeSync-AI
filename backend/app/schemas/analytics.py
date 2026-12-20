from decimal import Decimal
from typing import Any

from pydantic import BaseModel


class OverviewAnalytics(BaseModel):
    total_documents: int
    processed_documents: int
    failed_documents: int
    total_extractions: int
    total_internal_trades: int
    total_match_results: int
    matched_count: int
    unmatched_count: int
    match_rate: float
    pending_exceptions: int
    resolved_exceptions: int
    high_risk_exceptions: int
    total_exposure_usd: Decimal
    average_resolution_hours: float | None = None


class MatchingAnalytics(BaseModel):
    total_matches: int
    by_category: dict[str, int]
    by_status: dict[str, int]
    average_confidence: float
    match_rate: float
    discrepancies_by_field: dict[str, int]


class ExceptionAnalytics(BaseModel):
    total_exceptions: int
    by_status: dict[str, int]
    by_category: dict[str, int]
    by_risk_level: dict[str, int]
    by_priority: dict[str, int]
    open_exposure_usd: Decimal
    average_resolution_hours: float | None = None
    by_counterparty: list[dict[str, Any]]
