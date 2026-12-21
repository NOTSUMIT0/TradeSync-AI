from dataclasses import dataclass
from datetime import UTC, date, datetime
from decimal import ROUND_HALF_UP, Decimal

from app.core.config import get_settings
from app.models.enums import ExceptionCategory, Priority, RiskLevel

CATEGORY_SEVERITY: dict[str, int] = {
    ExceptionCategory.UNMATCHED_CONFIRMATION.value: 18,
    ExceptionCategory.MISSING_TRADE_INFORMATION.value: 16,
    ExceptionCategory.INSTRUMENT_MISMATCH.value: 15,
    ExceptionCategory.TRADE_REFERENCE_MISMATCH.value: 14,
    ExceptionCategory.COUNTERPARTY_MISMATCH.value: 13,
    ExceptionCategory.QUANTITY_MISMATCH.value: 12,
    ExceptionCategory.PRICE_MISMATCH.value: 10,
    ExceptionCategory.CURRENCY_MISMATCH.value: 10,
    ExceptionCategory.TRANSACTION_TYPE_MISMATCH.value: 9,
    ExceptionCategory.SETTLEMENT_DATE_MISMATCH.value: 8,
    ExceptionCategory.TRADE_DATE_MISMATCH.value: 7,
}


@dataclass(frozen=True)
class RiskAssessment:
    score: int
    level: str
    priority: str
    reason: str


def _days_until(target: date | None) -> int | None:
    if target is None:
        return None
    today = datetime.now(UTC).date()
    return (target - today).days


def risk_level_for_score(score: int) -> str:
    settings = get_settings()
    if score >= settings.risk_critical_threshold:
        return RiskLevel.CRITICAL.value
    if score >= settings.risk_high_threshold:
        return RiskLevel.HIGH.value
    if score >= max(30, settings.risk_high_threshold - 25):
        return RiskLevel.MEDIUM.value
    return RiskLevel.LOW.value


def priority_for_level(level: str) -> str:
    return {
        RiskLevel.CRITICAL.value: Priority.P1.value,
        RiskLevel.HIGH.value: Priority.P2.value,
        RiskLevel.MEDIUM.value: Priority.P3.value,
    }.get(level, Priority.P4.value)


def compute_risk_assessment(
    category: str,
    exposure_usd: Decimal,
    settlement_date: date | None,
) -> RiskAssessment:
    """Transparent rule-based risk score (deterministic, not ML)."""
    exposure = max(Decimal(exposure_usd or 0), Decimal("0"))
    exposure_for_log = max(exposure, Decimal("1000"))
    raw_exposure_component = exposure_for_log.log10() * Decimal("4.4")
    exposure_component = min(Decimal("34"), max(Decimal("6"), raw_exposure_component))
    severity = CATEGORY_SEVERITY.get(category, 10)

    days = _days_until(settlement_date)
    if days is None:
        urgency = 6
        urgency_reason = "settlement date unavailable"
    elif days <= 0:
        urgency = 20
        urgency_reason = f"settlement deadline passed or due today ({days}d)"
    elif days <= 1:
        urgency = 17
        urgency_reason = f"settles within 1 day ({days}d)"
    elif days <= 2:
        urgency = 13
        urgency_reason = f"settles within 2 days ({days}d)"
    elif days <= 4:
        urgency = 9
        urgency_reason = f"settles within 4 days ({days}d)"
    else:
        urgency = 5
        urgency_reason = f"settles in {days} days"

    raw_score = Decimal(24) + exposure_component + Decimal(severity) + Decimal(urgency)
    score = int(
        min(Decimal("99"), raw_score.quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    )
    level = risk_level_for_score(score)
    priority = priority_for_level(level)
    reason = (
        f"Rule-based risk score {score} ({level}, {priority}): base 24 + "
        f"category severity {severity} ({category}) + exposure component "
        f"{exposure_component.quantize(Decimal('0.1'))} "
        f"(USD {exposure:,.2f}) + settlement urgency {urgency} ({urgency_reason})."
    )
    return RiskAssessment(score=score, level=level, priority=priority, reason=reason)
