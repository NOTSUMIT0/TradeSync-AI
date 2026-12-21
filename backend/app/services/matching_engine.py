"""Deterministic, explainable, field-level trade matching engine."""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from typing import Any
from uuid import UUID

from rapidfuzz import fuzz

from app.core.config import get_settings
from app.models.enums import FieldStatus, MatchCategory, MatchStatus

FIELD_NAMES = [
    "Trade Reference",
    "Instrument",
    "Counterparty",
    "Quantity",
    "Price",
    "Currency",
    "Trade Date",
    "Settlement Date",
    "Transaction Type",
]

FIELD_PENALTY: dict[str, Decimal] = {
    "Trade Reference": Decimal("24"),
    "Instrument": Decimal("20"),
    "Counterparty": Decimal("18"),
    "Quantity": Decimal("22"),
    "Price": Decimal("20"),
    "Currency": Decimal("16"),
    "Trade Date": Decimal("14"),
    "Settlement Date": Decimal("12"),
    "Transaction Type": Decimal("12"),
}

LEGAL_SUFFIXES = {
    "ltd",
    "limited",
    "plc",
    "inc",
    "incorporated",
    "corp",
    "corporation",
    "llc",
    "llp",
    "lp",
    "sa",
    "se",
    "ag",
    "nv",
    "bv",
    "co",
    "company",
    "group",
    "holdings",
    "holding",
}


@dataclass(frozen=True)
class TradeSnapshot:
    id: UUID | None
    trade_reference: str | None
    instrument_name: str | None
    instrument_ticker: str | None
    instrument_isin: str | None
    counterparty_name: str | None
    quantity: Decimal | None
    price: Decimal | None
    currency: str | None
    trade_date: date | None
    settlement_date: date | None
    transaction_type: str | None


@dataclass(frozen=True)
class ToleranceConfig:
    price_pct: Decimal = Decimal("0.1")
    quantity_units: Decimal = Decimal("0")
    settlement_days: int = 0
    trade_date_days: int = 0
    reference_fuzzy_threshold: int = 90
    counterparty_fuzzy_threshold: int = 90
    min_candidate_score: float = 0.55

    @classmethod
    def from_settings(cls) -> ToleranceConfig:
        settings = get_settings()
        return cls(
            price_pct=settings.matching_price_tolerance_pct,
            quantity_units=settings.matching_quantity_tolerance_units,
            settlement_days=settings.matching_settlement_tolerance_days,
            trade_date_days=settings.matching_trade_date_tolerance_days,
            reference_fuzzy_threshold=settings.matching_reference_fuzzy_threshold,
            counterparty_fuzzy_threshold=(
                settings.matching_counterparty_fuzzy_threshold
            ),
            min_candidate_score=settings.matching_min_candidate_score,
        )

    def as_dict(self) -> dict[str, str | int | float]:
        return {
            "price_pct": decimal_str(self.price_pct),
            "quantity_units": decimal_str(self.quantity_units),
            "settlement_days": self.settlement_days,
            "trade_date_days": self.trade_date_days,
            "reference_fuzzy_threshold": self.reference_fuzzy_threshold,
            "counterparty_fuzzy_threshold": self.counterparty_fuzzy_threshold,
            "min_candidate_score": self.min_candidate_score,
        }


@dataclass(frozen=True)
class MatchOutcome:
    selected_trade_id: UUID | None
    selected_trade_reference: str | None
    category: str
    status: str
    confidence: Decimal
    fields: list[dict[str, Any]]
    discrepancies: list[dict[str, Any]]
    missing_fields: list[dict[str, Any]]
    candidates_considered: list[dict[str, Any]]
    selection_reason: str
    exposure_amount: Decimal | None
    exposure_currency: str | None
    exposure_usd: Decimal | None
    tolerances: dict[str, Any]


def normalize_text(value: str | None) -> str:
    if not value:
        return ""
    normalized = unicodedata.normalize("NFKC", value).strip().casefold()
    return re.sub(r"\s+", " ", normalized)


def normalize_reference(value: str | None) -> str:
    if not value:
        return ""
    return re.sub(r"[^A-Z0-9]", "", value.upper())


def normalize_company_name(value: str | None) -> str:
    tokens = re.findall(r"[a-z0-9]+", normalize_text(value))
    while len(tokens) > 1 and tokens[-1] in LEGAL_SUFFIXES:
        tokens.pop()
    return " ".join(tokens)


def normalize_currency(value: str | None) -> str:
    return (value or "").strip().upper()


def normalize_transaction_type(value: str | None) -> str:
    cleaned = re.sub(r"[^a-z]", "", normalize_text(value))
    if cleaned in {"buy", "b", "buyi", "buyr", "bought", "purchase"}:
        return "Buy"
    if cleaned in {"sell", "s", "selli", "sellr", "sold", "sale"}:
        return "Sell"
    return ""


def decimal_str(value: Decimal | None) -> str | None:
    if value is None:
        return None
    if value == 0:
        return "0"
    return format(value.normalize(), "f")


def _field(
    field: str,
    internal_value: Any,
    extracted_value: Any,
    status: FieldStatus,
    difference: str | None = None,
    method: str = "exact",
    score: float = 100.0,
) -> dict[str, Any]:
    return {
        "field": field,
        "internal_value": internal_value,
        "extracted_value": extracted_value,
        "status": status.value,
        "difference": difference,
        "method": method,
        "score": round(score, 2),
    }


def _compare_reference(
    internal: TradeSnapshot,
    extracted: TradeSnapshot,
    config: ToleranceConfig,
) -> dict[str, Any]:
    int_value = internal.trade_reference
    ext_value = extracted.trade_reference
    if not ext_value or not normalize_reference(ext_value):
        return _field(
            "Trade Reference",
            int_value,
            ext_value,
            FieldStatus.MISSING,
            "Field missing",
            "missing",
            0.0,
        )
    int_norm = normalize_reference(int_value)
    ext_norm = normalize_reference(ext_value)
    if int_norm == ext_norm:
        return _field(
            "Trade Reference", int_value, ext_value, FieldStatus.MATCH, None, "exact"
        )
    similarity = float(fuzz.ratio(int_norm, ext_norm))
    if similarity >= config.reference_fuzzy_threshold:
        return _field(
            "Trade Reference",
            int_value,
            ext_value,
            FieldStatus.PARTIAL,
            f"Fuzzy similarity {similarity:.1f}% (threshold "
            f"{config.reference_fuzzy_threshold}%)",
            "fuzzy",
            similarity,
        )
    return _field(
        "Trade Reference",
        int_value,
        ext_value,
        FieldStatus.MISMATCH,
        f"References differ (similarity {similarity:.1f}%)",
        "exact",
        similarity,
    )


def _instrument_exact(
    internal: TradeSnapshot, extracted: TradeSnapshot
) -> tuple[bool, str]:
    int_isin = (internal.instrument_isin or "").strip().upper()
    ext_isin = (extracted.instrument_isin or "").strip().upper()
    if int_isin and ext_isin:
        return int_isin == ext_isin, "isin"
    int_ticker = (internal.instrument_ticker or "").strip().upper()
    ext_ticker = (extracted.instrument_ticker or "").strip().upper()
    if int_ticker and ext_ticker:
        return int_ticker == ext_ticker, "ticker"
    int_name = normalize_company_name(internal.instrument_name)
    ext_name = normalize_company_name(extracted.instrument_name)
    if int_name and ext_name:
        return int_name == ext_name, "name"
    return False, "none"


def _instrument_label(snapshot: TradeSnapshot) -> str | None:
    parts = [
        part
        for part in (
            snapshot.instrument_name,
            snapshot.instrument_ticker,
            snapshot.instrument_isin,
        )
        if part
    ]
    if not parts:
        return None
    if snapshot.instrument_name and snapshot.instrument_ticker:
        label = f"{snapshot.instrument_name} · {snapshot.instrument_ticker}"
        if snapshot.instrument_isin:
            label += f" · {snapshot.instrument_isin}"
        return label
    return " · ".join(parts)


def _compare_instrument(
    internal: TradeSnapshot, extracted: TradeSnapshot
) -> dict[str, Any]:
    int_label = _instrument_label(internal)
    ext_label = _instrument_label(extracted)
    if not ext_label:
        return _field(
            "Instrument",
            int_label,
            None,
            FieldStatus.MISSING,
            "Field missing",
            "missing",
            0.0,
        )

    int_isin = (internal.instrument_isin or "").strip().upper()
    ext_isin = (extracted.instrument_isin or "").strip().upper()
    if int_isin and ext_isin:
        if int_isin == ext_isin:
            return _field(
                "Instrument",
                int_label,
                ext_label,
                FieldStatus.MATCH,
                None,
                "exact:isin",
            )
        return _field(
            "Instrument",
            int_label,
            ext_label,
            FieldStatus.MISMATCH,
            f"ISIN differs: {int_isin} vs {ext_isin}",
            "exact:isin",
            0.0,
        )

    int_ticker = (internal.instrument_ticker or "").strip().upper()
    ext_ticker = (extracted.instrument_ticker or "").strip().upper()
    if int_ticker and ext_ticker and int_ticker == ext_ticker:
        return _field(
            "Instrument",
            int_label,
            ext_label,
            FieldStatus.MATCH,
            None,
            "exact:ticker",
        )

    int_name = normalize_company_name(internal.instrument_name)
    ext_name = normalize_company_name(extracted.instrument_name)
    name_sim = float(fuzz.WRatio(int_name, ext_name)) if int_name and ext_name else 0.0
    ticker_sim = (
        float(fuzz.ratio(int_ticker, ext_ticker)) if int_ticker and ext_ticker else 0.0
    )

    if int_name and ext_name and int_name == ext_name:
        return _field(
            "Instrument",
            int_label,
            ext_label,
            FieldStatus.MATCH,
            None,
            "exact:name",
        )

    if int_ticker and ext_ticker and int_ticker != ext_ticker:
        if name_sim >= 95.0:
            return _field(
                "Instrument",
                int_label,
                ext_label,
                FieldStatus.PARTIAL,
                f"Ticker differs ({int_ticker} vs {ext_ticker}) but names are "
                f"{name_sim:.1f}% similar",
                "fuzzy",
                name_sim,
            )
        return _field(
            "Instrument",
            int_label,
            ext_label,
            FieldStatus.MISMATCH,
            "Different security (ticker and name differ)",
            "exact",
            max(name_sim, ticker_sim),
        )

    best = max(name_sim, ticker_sim)
    if best >= 92.0:
        return _field(
            "Instrument",
            int_label,
            ext_label,
            FieldStatus.PARTIAL,
            f"Instrument fuzzy similarity {best:.1f}%",
            "fuzzy",
            best,
        )
    return _field(
        "Instrument",
        int_label,
        ext_label,
        FieldStatus.MISMATCH,
        "Different security",
        "exact",
        best,
    )


def _compare_counterparty(
    internal: TradeSnapshot,
    extracted: TradeSnapshot,
    config: ToleranceConfig,
) -> dict[str, Any]:
    int_value = internal.counterparty_name
    ext_value = extracted.counterparty_name
    if not ext_value or not normalize_text(ext_value):
        return _field(
            "Counterparty",
            int_value,
            ext_value,
            FieldStatus.MISSING,
            "Field missing",
            "missing",
            0.0,
        )
    int_norm = normalize_company_name(int_value)
    ext_norm = normalize_company_name(ext_value)
    if int_norm and int_norm == ext_norm:
        return _field(
            "Counterparty", int_value, ext_value, FieldStatus.MATCH, None, "exact"
        )
    similarity = (
        float(fuzz.WRatio(int_norm, ext_norm)) if int_norm and ext_norm else 0.0
    )
    if similarity >= config.counterparty_fuzzy_threshold:
        return _field(
            "Counterparty",
            int_value,
            ext_value,
            FieldStatus.PARTIAL,
            f"Fuzzy similarity {similarity:.1f}% (threshold "
            f"{config.counterparty_fuzzy_threshold}%)",
            "fuzzy",
            similarity,
        )
    return _field(
        "Counterparty",
        int_value,
        ext_value,
        FieldStatus.MISMATCH,
        f"Counterparty differs (similarity {similarity:.1f}%)",
        "exact",
        similarity,
    )


def _compare_quantity(
    internal: TradeSnapshot,
    extracted: TradeSnapshot,
    config: ToleranceConfig,
) -> dict[str, Any]:
    int_value = internal.quantity
    ext_value = extracted.quantity
    int_display = decimal_str(int_value)
    ext_display = decimal_str(ext_value)
    if ext_value is None or ext_value <= 0:
        return _field(
            "Quantity",
            int_display,
            ext_display,
            FieldStatus.MISSING,
            "Field missing",
            "missing",
            0.0,
        )
    if int_value is None:
        return _field(
            "Quantity",
            int_display,
            ext_display,
            FieldStatus.MISSING,
            "Internal value missing",
            "missing",
            0.0,
        )
    diff = ext_value - int_value
    if diff == 0:
        return _field(
            "Quantity", int_display, ext_display, FieldStatus.MATCH, None, "exact"
        )
    if abs(diff) <= max(Decimal("0"), config.quantity_units):
        return _field(
            "Quantity",
            int_display,
            ext_display,
            FieldStatus.PARTIAL,
            f"{'+' if diff > 0 else ''}{decimal_str(diff)} units (within tolerance "
            f"{decimal_str(config.quantity_units)})",
            "tolerance",
            100.0,
        )
    return _field(
        "Quantity",
        int_display,
        ext_display,
        FieldStatus.MISMATCH,
        f"{'+' if diff > 0 else ''}{decimal_str(diff)} units",
        "exact",
        0.0,
    )


def _compare_price(
    internal: TradeSnapshot,
    extracted: TradeSnapshot,
    config: ToleranceConfig,
) -> dict[str, Any]:
    int_value = internal.price
    ext_value = extracted.price
    int_display = decimal_str(int_value)
    ext_display = decimal_str(ext_value)
    if ext_value is None or ext_value <= 0:
        return _field(
            "Price",
            int_display,
            ext_display,
            FieldStatus.MISSING,
            "Field missing",
            "missing",
            0.0,
        )
    if int_value is None or int_value <= 0:
        return _field(
            "Price",
            int_display,
            ext_display,
            FieldStatus.MISSING,
            "Internal value missing",
            "missing",
            0.0,
        )
    diff = ext_value - int_value
    if diff == 0:
        return _field(
            "Price", int_display, ext_display, FieldStatus.MATCH, None, "exact"
        )
    pct = (diff / int_value) * Decimal("100")
    pct_display = pct.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    if abs(pct) <= max(Decimal("0"), config.price_pct):
        return _field(
            "Price",
            int_display,
            ext_display,
            FieldStatus.PARTIAL,
            f"{'+' if pct > 0 else ''}{pct_display}% (within tolerance "
            f"{decimal_str(config.price_pct)}%)",
            "tolerance",
            100.0,
        )
    return _field(
        "Price",
        int_display,
        ext_display,
        FieldStatus.MISMATCH,
        f"{'+' if pct > 0 else ''}{pct_display}%",
        "exact",
        0.0,
    )


def _compare_currency(
    internal: TradeSnapshot, extracted: TradeSnapshot
) -> dict[str, Any]:
    int_value = normalize_currency(internal.currency) or None
    ext_value = normalize_currency(extracted.currency) or None
    if not ext_value:
        return _field(
            "Currency",
            int_value,
            None,
            FieldStatus.MISSING,
            "Field missing",
            "missing",
            0.0,
        )
    if int_value == ext_value:
        return _field(
            "Currency", int_value, ext_value, FieldStatus.MATCH, None, "exact"
        )
    return _field(
        "Currency",
        int_value,
        ext_value,
        FieldStatus.MISMATCH,
        f"Currency differs: {int_value} vs {ext_value}",
        "exact",
        0.0,
    )


def _compare_date(
    field_name: str,
    internal_value: date | None,
    extracted_value: date | None,
    tolerance_days: int,
) -> dict[str, Any]:
    int_display = internal_value.isoformat() if internal_value else None
    ext_display = extracted_value.isoformat() if extracted_value else None
    if extracted_value is None:
        return _field(
            field_name,
            int_display,
            ext_display,
            FieldStatus.MISSING,
            "Field missing",
            "missing",
            0.0,
        )
    if internal_value is None:
        return _field(
            field_name,
            int_display,
            ext_display,
            FieldStatus.MISSING,
            "Internal value missing",
            "missing",
            0.0,
        )
    diff_days = (extracted_value - internal_value).days
    if diff_days == 0:
        return _field(
            field_name, int_display, ext_display, FieldStatus.MATCH, None, "exact"
        )
    if abs(diff_days) <= max(0, tolerance_days):
        return _field(
            field_name,
            int_display,
            ext_display,
            FieldStatus.PARTIAL,
            f"{diff_days:+d} day{'s' if abs(diff_days) != 1 else ''} (within "
            f"tolerance {tolerance_days} days)",
            "tolerance",
            100.0,
        )
    return _field(
        field_name,
        int_display,
        ext_display,
        FieldStatus.MISMATCH,
        f"{diff_days:+d} day{'s' if abs(diff_days) != 1 else ''}",
        "exact",
        0.0,
    )


def _compare_transaction_type(
    internal: TradeSnapshot, extracted: TradeSnapshot
) -> dict[str, Any]:
    int_value = normalize_transaction_type(internal.transaction_type)
    ext_value = normalize_transaction_type(extracted.transaction_type)
    int_display = int_value or internal.transaction_type
    ext_display = ext_value or extracted.transaction_type
    if not ext_display:
        return _field(
            "Transaction Type",
            int_display,
            None,
            FieldStatus.MISSING,
            "Field missing",
            "missing",
            0.0,
        )
    if ext_value and int_value == ext_value:
        return _field(
            "Transaction Type",
            int_display,
            ext_display,
            FieldStatus.MATCH,
            None,
            "exact",
        )
    return _field(
        "Transaction Type",
        int_display,
        ext_display,
        FieldStatus.MISMATCH,
        f"Transaction type differs: {int_display} vs {ext_display}",
        "exact",
        0.0,
    )


def compare_fields(
    internal: TradeSnapshot,
    extracted: TradeSnapshot,
    config: ToleranceConfig,
) -> list[dict[str, Any]]:
    return [
        _compare_reference(internal, extracted, config),
        _compare_instrument(internal, extracted),
        _compare_counterparty(internal, extracted, config),
        _compare_quantity(internal, extracted, config),
        _compare_price(internal, extracted, config),
        _compare_currency(internal, extracted),
        _compare_date(
            "Trade Date",
            internal.trade_date,
            extracted.trade_date,
            config.trade_date_days,
        ),
        _compare_date(
            "Settlement Date",
            internal.settlement_date,
            extracted.settlement_date,
            config.settlement_days,
        ),
        _compare_transaction_type(internal, extracted),
    ]


def _ratio_100(a: str | None, b: str | None) -> float:
    if not a or not b:
        return 0.0
    return float(fuzz.WRatio(a, b))


def _reference_similarity(a: str | None, b: str | None) -> tuple[float, bool]:
    a_norm = normalize_reference(a)
    b_norm = normalize_reference(b)
    if not a_norm or not b_norm:
        return 0.0, False
    if a_norm == b_norm:
        return 100.0, True
    return float(fuzz.ratio(a_norm, b_norm)), False


def _instrument_similarity(
    internal: TradeSnapshot, extracted: TradeSnapshot
) -> tuple[float, bool]:
    int_isin = (internal.instrument_isin or "").strip().upper()
    ext_isin = (extracted.instrument_isin or "").strip().upper()
    if int_isin and ext_isin:
        return (100.0, True) if int_isin == ext_isin else (0.0, False)
    int_ticker = (internal.instrument_ticker or "").strip().upper()
    ext_ticker = (extracted.instrument_ticker or "").strip().upper()
    if int_ticker and ext_ticker:
        if int_ticker == ext_ticker:
            return 100.0, True
    name_sim = _ratio_100(
        normalize_company_name(internal.instrument_name),
        normalize_company_name(extracted.instrument_name),
    )
    ticker_sim = (
        float(fuzz.ratio(int_ticker, ext_ticker)) if int_ticker and ext_ticker else 0.0
    )
    best = max(name_sim, ticker_sim)
    exact = False
    if int_ticker and ext_ticker and int_ticker != ext_ticker and name_sim < 95:
        return min(best, 70.0), False
    return best, exact


def _numeric_similarity(
    internal_value: Decimal | None,
    extracted_value: Decimal | None,
) -> float:
    if (
        internal_value is None
        or extracted_value is None
        or internal_value <= 0
        or extracted_value <= 0
    ):
        return 0.0
    if internal_value == extracted_value:
        return 100.0
    relative_pct = (
        abs(extracted_value - internal_value) / abs(internal_value) * Decimal("100")
    )
    score = Decimal("100") - (relative_pct * Decimal("2"))
    return float(max(Decimal("0"), min(Decimal("100"), score)))


def _date_similarity(a: date | None, b: date | None) -> float:
    if a is None or b is None:
        return 0.0
    if a == b:
        return 100.0
    diff = abs((a - b).days)
    return float(max(0, 100 - diff * 5))


def _evaluate_candidate(
    internal: TradeSnapshot, extracted: TradeSnapshot, config: ToleranceConfig
) -> dict[str, Any]:
    ref_sim, ref_exact = _reference_similarity(
        internal.trade_reference, extracted.trade_reference
    )
    instrument_sim, instrument_exact = _instrument_similarity(internal, extracted)
    cp_sim = _ratio_100(
        normalize_company_name(internal.counterparty_name),
        normalize_company_name(extracted.counterparty_name),
    )
    qty_sim = _numeric_similarity(internal.quantity, extracted.quantity)
    price_sim = _numeric_similarity(internal.price, extracted.price)
    currency_match = bool(
        normalize_currency(internal.currency)
        and normalize_currency(internal.currency)
        == normalize_currency(extracted.currency)
    )
    trade_date_sim = _date_similarity(internal.trade_date, extracted.trade_date)
    settlement_sim = _date_similarity(
        internal.settlement_date, extracted.settlement_date
    )
    int_txn = normalize_transaction_type(internal.transaction_type)
    ext_txn = normalize_transaction_type(extracted.transaction_type)
    txn_match = bool(int_txn and int_txn == ext_txn)

    score = (
        0.34 * ref_sim
        + 0.18 * instrument_sim
        + 0.12 * cp_sim
        + 0.10 * qty_sim
        + 0.10 * price_sim
        + 0.04 * (100.0 if currency_match else 0.0)
        + 0.04 * trade_date_sim
        + 0.04 * settlement_sim
        + 0.04 * (100.0 if txn_match else 0.0)
    ) / 100.0

    ref_ok = bool(
        ref_exact
        or (
            ref_sim >= config.reference_fuzzy_threshold
            and (extracted.trade_reference and internal.trade_reference)
        )
    )
    cp_ok = bool(
        cp_sim >= config.counterparty_fuzzy_threshold
        and extracted.counterparty_name
        and internal.counterparty_name
    )
    quantity_ok = (
        internal.quantity is not None
        and extracted.quantity is not None
        and (
            abs(extracted.quantity - internal.quantity)
            <= max(Decimal("0"), config.quantity_units)
            or qty_sim >= 99.0
        )
    )
    price_ok = (
        internal.price is not None
        and extracted.price is not None
        and (
            abs(extracted.price - internal.price) / abs(internal.price)
            <= max(Decimal("0"), config.price_pct) / Decimal("100")
            or price_sim >= 99.0
        )
    )
    trade_date_ok = bool(
        internal.trade_date
        and extracted.trade_date
        and internal.trade_date == extracted.trade_date
    )
    settlement_ok = bool(
        internal.settlement_date
        and extracted.settlement_date
        and internal.settlement_date == extracted.settlement_date
    )

    strong_signals = sum(
        1
        for flag in (
            ref_ok,
            instrument_exact,
            cp_ok,
            quantity_ok,
            price_ok,
            trade_date_ok,
            settlement_ok,
            txn_match,
        )
        if flag
    )
    eligible = score >= config.min_candidate_score and (
        ref_exact or strong_signals >= 2
    )

    signals = {
        "reference_exact": ref_exact,
        "reference_similarity": round(ref_sim, 2),
        "instrument_similarity": round(instrument_sim, 2),
        "instrument_exact": instrument_exact,
        "counterparty_similarity": round(cp_sim, 2),
        "quantity_similarity": round(qty_sim, 2),
        "price_similarity": round(price_sim, 2),
        "currency_match": currency_match,
        "trade_date_similarity": round(trade_date_sim, 2),
        "trade_date_match": trade_date_ok,
        "settlement_date_similarity": round(settlement_sim, 2),
        "settlement_date_match": settlement_ok,
        "transaction_type_match": txn_match,
        "strong_signal_count": strong_signals,
    }
    reason_parts = []
    if ref_exact:
        reason_parts.append("exact trade reference match")
    elif ref_sim >= config.reference_fuzzy_threshold:
        reason_parts.append(
            f"fuzzy trade reference similarity {ref_sim:.1f}% "
            f"(threshold {config.reference_fuzzy_threshold}%)"
        )
    elif not extracted.trade_reference:
        reason_parts.append("extracted trade reference missing")
    else:
        reason_parts.append(f"trade reference similarity {ref_sim:.1f}%")
    if instrument_exact:
        reason_parts.append("exact instrument match")
    elif instrument_sim > 0:
        reason_parts.append(f"instrument similarity {instrument_sim:.1f}%")
    if cp_ok:
        reason_parts.append(f"counterparty similarity {cp_sim:.1f}%")
    reason_parts.append(f"composite score {score:.4f}")
    if not eligible:
        reason_parts.append(
            f"below eligibility threshold {config.min_candidate_score:.2f}"
        )

    return {
        "internal_trade_id": str(internal.id) if internal.id else None,
        "trade_reference": internal.trade_reference,
        "score": round(score, 4),
        "eligible": eligible,
        "signals": signals,
        "reason": "; ".join(reason_parts),
    }


def _to_usd(
    amount: Decimal, currency: str | None, fx_rates: dict[str, Decimal]
) -> Decimal | None:
    if not currency:
        return None
    rate = fx_rates.get(currency.upper())
    if rate is None:
        return None
    return (amount * rate).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _quantize_exposure(amount: Decimal) -> Decimal:
    return amount.quantize(Decimal("0.000001"), rounding=ROUND_HALF_UP)


def _compute_exposure(
    extracted: TradeSnapshot,
    internal: TradeSnapshot | None,
    fields: list[dict[str, Any]],
    fx_rates: dict[str, Decimal],
) -> tuple[Decimal | None, str | None, Decimal | None]:
    if internal is None:
        if extracted.quantity is None or extracted.price is None:
            return None, extracted.currency, None
        amount = _quantize_exposure(extracted.quantity * extracted.price)
        currency = extracted.currency
        return amount, currency, _to_usd(amount, currency, fx_rates)

    if internal.quantity is None or internal.price is None:
        return None, internal.currency, None
    notional = internal.quantity * internal.price
    field_map = {item["field"]: item for item in fields}

    quantity_field = field_map.get("Quantity")
    if (
        quantity_field
        and quantity_field["status"] == FieldStatus.MISMATCH.value
        and extracted.quantity is not None
    ):
        amount = abs(extracted.quantity - internal.quantity) * internal.price
    elif (
        field_map.get("Price", {}).get("status") == FieldStatus.MISMATCH.value
        and extracted.price is not None
    ):
        amount = abs(extracted.price - internal.price) * internal.quantity
    elif (
        field_map.get("Settlement Date", {}).get("status") == FieldStatus.MISMATCH.value
    ):
        amount = notional * Decimal("0.08")
    else:
        amount = notional
    amount = _quantize_exposure(amount)
    currency = internal.currency
    return amount, currency, _to_usd(amount, currency, fx_rates)


def _missing_field_comparison(
    extracted: TradeSnapshot,
) -> list[dict[str, Any]]:
    values = {
        "Trade Reference": extracted.trade_reference,
        "Instrument": _instrument_label(extracted),
        "Counterparty": extracted.counterparty_name,
        "Quantity": decimal_str(extracted.quantity),
        "Price": decimal_str(extracted.price),
        "Currency": normalize_currency(extracted.currency) or None,
        "Trade Date": extracted.trade_date.isoformat()
        if extracted.trade_date
        else None,
        "Settlement Date": extracted.settlement_date.isoformat()
        if extracted.settlement_date
        else None,
        "Transaction Type": normalize_transaction_type(extracted.transaction_type)
        or extracted.transaction_type,
    }
    return [
        _field(
            field_name,
            None,
            values.get(field_name),
            FieldStatus.MISSING,
            "No internal trade candidate selected",
            "unmatched",
            0.0,
        )
        for field_name in FIELD_NAMES
    ]


def _category_for_fields(fields: list[dict[str, Any]]) -> str:
    statuses = {item["status"] for item in fields}
    if FieldStatus.MISMATCH.value in statuses:
        return MatchCategory.MISMATCH.value
    if FieldStatus.MISSING.value in statuses:
        return MatchCategory.PARTIAL.value
    partials = [item for item in fields if item["status"] == FieldStatus.PARTIAL.value]
    if partials:
        if all(item["method"] == "tolerance" for item in partials):
            return MatchCategory.TOLERANCE.value
        return MatchCategory.PARTIAL.value
    return MatchCategory.EXACT.value


def _confidence_for_fields(fields: list[dict[str, Any]]) -> Decimal:
    penalties = Decimal("0")
    for item in fields:
        weight = FIELD_PENALTY.get(item["field"], Decimal("15"))
        if item["status"] == FieldStatus.MISMATCH.value:
            penalties += weight
        elif item["status"] == FieldStatus.MISSING.value:
            penalties += weight + Decimal("6")
        elif item["status"] == FieldStatus.PARTIAL.value:
            penalties += Decimal("3") if item["method"] == "tolerance" else Decimal("5")
    score = max(Decimal("20"), min(Decimal("100"), Decimal("100") - penalties))
    return score.quantize(Decimal("0.01"))


def match_extracted_against_candidates(
    extracted: TradeSnapshot,
    candidates: Sequence[TradeSnapshot],
    *,
    config: ToleranceConfig | None = None,
    fx_rates: dict[str, Decimal] | None = None,
    forced_internal_trade_id: UUID | None = None,
    include_ineligible_top: int = 5,
) -> MatchOutcome:
    """Deterministically select the best candidate and compare all fields."""
    config = config or ToleranceConfig.from_settings()
    fx_rates = fx_rates or get_settings().fx_rates
    tolerances = config.as_dict()

    evaluated: list[tuple[TradeSnapshot, dict[str, Any]]] = []
    for candidate in candidates:
        evaluation = _evaluate_candidate(candidate, extracted, config)
        if (
            forced_internal_trade_id is not None
            and candidate.id == forced_internal_trade_id
        ):
            evaluation["eligible"] = True
            evaluation["forced_selection"] = True
        evaluated.append((candidate, evaluation))

    evaluated.sort(
        key=lambda item: (
            -float(item[1]["score"]),
            0 if item[1]["signals"]["reference_exact"] else 1,
            -float(item[1]["signals"]["reference_similarity"]),
            -float(item[1]["signals"]["instrument_similarity"]),
            str(item[0].trade_reference or ""),
            str(item[0].id or ""),
        )
    )

    selected_snapshot: TradeSnapshot | None = None
    selected_eval: dict[str, Any] | None = None
    if forced_internal_trade_id is not None:
        for snapshot, evaluation in evaluated:
            if snapshot.id == forced_internal_trade_id:
                selected_snapshot = snapshot
                selected_eval = evaluation
                break
    else:
        for snapshot, evaluation in evaluated:
            if evaluation["eligible"]:
                selected_snapshot = snapshot
                selected_eval = evaluation
                break

    candidates_considered: list[dict[str, Any]] = []
    for index, (_, evaluation) in enumerate(
        evaluated[: max(include_ineligible_top, 1)]
    ):
        entry = dict(evaluation)
        entry["rank"] = index + 1
        entry["selected"] = bool(
            selected_snapshot is not None
            and evaluation["internal_trade_id"] == str(selected_snapshot.id)
        )
        candidates_considered.append(entry)

    if selected_snapshot is None or selected_eval is None:
        fields = _missing_field_comparison(extracted)
        discrepancies = fields[:]
        missing_fields = fields[:]
        amount, currency, exposure_usd = _compute_exposure(
            extracted, None, fields, fx_rates
        )
        if evaluated:
            best_score = evaluated[0][1]["score"]
            selection_reason = (
                "No eligible internal trade candidate selected: best candidate "
                f"{evaluated[0][0].trade_reference} scored {best_score:.4f}, "
                f"minimum candidate score is {config.min_candidate_score:.2f}."
            )
        else:
            selection_reason = "No internal trade candidates available for matching."
        return MatchOutcome(
            selected_trade_id=None,
            selected_trade_reference=None,
            category=MatchCategory.UNMATCHED.value,
            status=MatchStatus.EXCEPTION.value,
            confidence=Decimal("0.00"),
            fields=fields,
            discrepancies=discrepancies,
            missing_fields=missing_fields,
            candidates_considered=candidates_considered,
            selection_reason=selection_reason,
            exposure_amount=amount,
            exposure_currency=currency,
            exposure_usd=exposure_usd,
            tolerances=tolerances,
        )

    fields = compare_fields(selected_snapshot, extracted, config)
    discrepancies = [
        item
        for item in fields
        if item["status"] in {FieldStatus.MISMATCH.value, FieldStatus.MISSING.value}
    ]
    missing_fields = [
        item for item in fields if item["status"] == FieldStatus.MISSING.value
    ]
    category = _category_for_fields(fields)
    status = (
        MatchStatus.MATCHED.value
        if category in {MatchCategory.EXACT.value, MatchCategory.TOLERANCE.value}
        else MatchStatus.EXCEPTION.value
    )
    confidence = _confidence_for_fields(fields)
    amount, currency, exposure_usd = _compute_exposure(
        extracted, selected_snapshot, fields, fx_rates
    )

    if (
        forced_internal_trade_id is not None
        and selected_snapshot.id == forced_internal_trade_id
    ):
        selection_reason = (
            f"Internal trade {selected_snapshot.trade_reference} was explicitly "
            f"selected for matching; composite similarity "
            f"{selected_eval['score']:.4f}."
        )
    elif selected_eval["signals"]["reference_exact"]:
        selection_reason = (
            f"Exact trade reference match on {selected_snapshot.trade_reference}. "
            f"Composite score {selected_eval['score']:.4f}."
        )
    else:
        selection_reason = (
            f"Selected {selected_snapshot.trade_reference} by deterministic "
            f"composite candidate score {selected_eval['score']:.4f}: "
            f"{selected_eval['reason']}."
        )
    if len(evaluated) > 1:
        runner_up = evaluated[1][1]
        selection_reason += (
            f" Runner-up {evaluated[1][0].trade_reference} scored "
            f"{runner_up['score']:.4f}."
        )

    return MatchOutcome(
        selected_trade_id=selected_snapshot.id,
        selected_trade_reference=selected_snapshot.trade_reference,
        category=category,
        status=status,
        confidence=confidence,
        fields=fields,
        discrepancies=discrepancies,
        missing_fields=missing_fields,
        candidates_considered=candidates_considered,
        selection_reason=selection_reason,
        exposure_amount=amount,
        exposure_currency=currency,
        exposure_usd=exposure_usd,
        tolerances=tolerances,
    )


def snapshot_from_extracted(record: Any) -> TradeSnapshot:
    return TradeSnapshot(
        id=None,
        trade_reference=record.trade_reference,
        instrument_name=record.instrument_name,
        instrument_ticker=record.instrument_ticker,
        instrument_isin=record.instrument_isin,
        counterparty_name=record.counterparty_name,
        quantity=record.quantity,
        price=record.price,
        currency=record.currency,
        trade_date=record.trade_date,
        settlement_date=record.settlement_date,
        transaction_type=record.transaction_type,
    )


def snapshot_from_trade(trade: Any) -> TradeSnapshot:
    counterparty_name = None
    if getattr(trade, "counterparty", None) is not None:
        counterparty_name = trade.counterparty.name
    return TradeSnapshot(
        id=trade.id,
        trade_reference=trade.trade_reference,
        instrument_name=trade.instrument_name,
        instrument_ticker=trade.instrument_ticker,
        instrument_isin=trade.instrument_isin,
        counterparty_name=counterparty_name,
        quantity=trade.quantity,
        price=trade.price,
        currency=trade.currency,
        trade_date=trade.trade_date,
        settlement_date=trade.settlement_date,
        transaction_type=trade.transaction_type,
    )


def iter_candidates(trades: Iterable[Any]) -> list[TradeSnapshot]:
    return [snapshot_from_trade(trade) for trade in trades]
