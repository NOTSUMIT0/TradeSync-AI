from __future__ import annotations

from datetime import UTC, datetime
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.db.models import (
    Document,
    ExceptionRecord,
    ExtractedTradeRecord,
    MatchResult,
    Trade,
)
from app.models.enums import (
    ExceptionCategory,
    ExceptionStatus,
    MatchCategory,
    MatchStatus,
    Priority,
    RiskLevel,
)
from app.schemas.analytics import (
    ExceptionAnalytics,
    MatchingAnalytics,
    OverviewAnalytics,
)


def _hours_between(start: datetime | None, end: datetime | None) -> float | None:
    if start is None or end is None:
        return None
    if start.tzinfo is None:
        start = start.replace(tzinfo=UTC)
    if end.tzinfo is None:
        end = end.replace(tzinfo=UTC)
    return max(0.0, (end - start).total_seconds() / 3600.0)


def _average_resolution_hours(exceptions: list[ExceptionRecord]) -> float | None:
    durations = [
        duration
        for exception in exceptions
        if exception.status == ExceptionStatus.RESOLVED.value
        and (duration := _hours_between(exception.created_at, exception.resolved_at))
        is not None
    ]
    if not durations:
        return None
    return round(sum(durations) / len(durations), 2)


def overview_analytics(db: Session) -> OverviewAnalytics:
    total_documents = db.scalar(select(func.count(Document.id))) or 0
    processed_documents = (
        db.scalar(select(func.count(Document.id)).where(Document.status == "processed"))
        or 0
    )
    failed_documents = (
        db.scalar(select(func.count(Document.id)).where(Document.status == "failed"))
        or 0
    )
    total_extractions = db.scalar(select(func.count(ExtractedTradeRecord.id))) or 0
    total_internal_trades = db.scalar(select(func.count(Trade.id))) or 0
    total_match_results = db.scalar(select(func.count(MatchResult.id))) or 0
    matched_count = (
        db.scalar(
            select(func.count(MatchResult.id)).where(
                MatchResult.status == MatchStatus.MATCHED.value
            )
        )
        or 0
    )
    unmatched_count = (
        db.scalar(
            select(func.count(MatchResult.id)).where(
                MatchResult.category == MatchCategory.UNMATCHED.value
            )
        )
        or 0
    )
    match_rate = (
        round(matched_count / total_match_results * 100, 2)
        if total_match_results
        else 0.0
    )
    pending_exceptions = (
        db.scalar(
            select(func.count(ExceptionRecord.id)).where(
                ExceptionRecord.status != ExceptionStatus.RESOLVED.value
            )
        )
        or 0
    )
    resolved_exceptions = (
        db.scalar(
            select(func.count(ExceptionRecord.id)).where(
                ExceptionRecord.status == ExceptionStatus.RESOLVED.value
            )
        )
        or 0
    )
    high_risk_exceptions = (
        db.scalar(
            select(func.count(ExceptionRecord.id)).where(
                ExceptionRecord.risk_level.in_(
                    [RiskLevel.HIGH.value, RiskLevel.CRITICAL.value]
                )
            )
        )
        or 0
    )
    open_exposure = db.scalar(
        select(func.coalesce(func.sum(ExceptionRecord.exposure_usd), 0)).where(
            ExceptionRecord.status != ExceptionStatus.RESOLVED.value
        )
    )
    all_exceptions = list(db.scalars(select(ExceptionRecord)).all())
    return OverviewAnalytics(
        total_documents=total_documents,
        processed_documents=processed_documents,
        failed_documents=failed_documents,
        total_extractions=total_extractions,
        total_internal_trades=total_internal_trades,
        total_match_results=total_match_results,
        matched_count=matched_count,
        unmatched_count=unmatched_count,
        match_rate=match_rate,
        pending_exceptions=pending_exceptions,
        resolved_exceptions=resolved_exceptions,
        high_risk_exceptions=high_risk_exceptions,
        total_exposure_usd=Decimal(str(open_exposure or 0)).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        ),
        average_resolution_hours=_average_resolution_hours(all_exceptions),
    )


def matching_analytics(db: Session) -> MatchingAnalytics:
    results = list(db.scalars(select(MatchResult)).all())
    by_category = {category.value: 0 for category in MatchCategory}
    by_status = {status.value: 0 for status in MatchStatus}
    discrepancies_by_field: dict[str, int] = {}
    confidence_total = Decimal("0")
    for result in results:
        by_category[result.category] = by_category.get(result.category, 0) + 1
        by_status[result.status] = by_status.get(result.status, 0) + 1
        confidence_total += result.confidence or Decimal("0")
        for discrepancy in result.discrepancies or []:
            field = discrepancy.get("field")
            if field:
                discrepancies_by_field[field] = discrepancies_by_field.get(field, 0) + 1
    total = len(results)
    matched = sum(1 for result in results if result.status == MatchStatus.MATCHED.value)
    return MatchingAnalytics(
        total_matches=total,
        by_category=by_category,
        by_status=by_status,
        average_confidence=(
            round(float(confidence_total / total), 2) if total else 0.0
        ),
        match_rate=round(matched / total * 100, 2) if total else 0.0,
        discrepancies_by_field=discrepancies_by_field,
    )


def exception_analytics(db: Session) -> ExceptionAnalytics:
    exceptions = list(
        db.scalars(
            select(ExceptionRecord).options(
                joinedload(ExceptionRecord.internal_trade).joinedload(
                    Trade.counterparty
                )
            )
        ).all()
    )
    by_status = {status.value: 0 for status in ExceptionStatus}
    by_category = {category.value: 0 for category in ExceptionCategory}
    by_risk_level = {level.value: 0 for level in RiskLevel}
    by_priority = {priority.value: 0 for priority in Priority}
    open_exposure = Decimal("0")
    by_counterparty_map: dict[str, dict[str, object]] = {}

    for exception in exceptions:
        by_status[exception.status] = by_status.get(exception.status, 0) + 1
        by_category[exception.category] = by_category.get(exception.category, 0) + 1
        by_risk_level[exception.risk_level] = (
            by_risk_level.get(exception.risk_level, 0) + 1
        )
        by_priority[exception.priority] = by_priority.get(exception.priority, 0) + 1
        counterparty_name = "Unmatched confirmation"
        if (
            exception.internal_trade is not None
            and exception.internal_trade.counterparty
        ):
            counterparty_name = exception.internal_trade.counterparty.name
        entry = by_counterparty_map.setdefault(
            counterparty_name,
            {
                "counterparty": counterparty_name,
                "open_exceptions": 0,
                "exposure_usd": Decimal("0"),
            },
        )
        if exception.status != ExceptionStatus.RESOLVED.value:
            open_exposure += exception.exposure_usd or Decimal("0")
            entry["open_exceptions"] = int(entry["open_exceptions"]) + 1
            entry["exposure_usd"] = Decimal(str(entry["exposure_usd"])) + (
                exception.exposure_usd or Decimal("0")
            )

    by_counterparty = sorted(
        [
            {
                "counterparty": entry["counterparty"],
                "open_exceptions": entry["open_exceptions"],
                "exposure_usd": str(
                    Decimal(str(entry["exposure_usd"])).quantize(
                        Decimal("0.01"), rounding=ROUND_HALF_UP
                    )
                ),
            }
            for entry in by_counterparty_map.values()
            if int(entry["open_exceptions"]) > 0
        ],
        key=lambda item: (-int(item["open_exceptions"]), item["counterparty"]),
    )[:10]

    return ExceptionAnalytics(
        total_exceptions=len(exceptions),
        by_status=by_status,
        by_category=by_category,
        by_risk_level=by_risk_level,
        by_priority=by_priority,
        open_exposure_usd=open_exposure.quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        ),
        average_resolution_hours=_average_resolution_hours(exceptions),
        by_counterparty=by_counterparty,
    )
