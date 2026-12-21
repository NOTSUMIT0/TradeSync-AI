"""Label-driven extraction for free-text, PDF, email and SWIFT content."""

from __future__ import annotations

import re
from typing import Any

from app.services.extraction.nlp import analyze_text
from app.services.extraction.parsing import REFERENCE_PATTERN, normalize_extraction
from app.services.extraction.types import ExtractionResult

LABEL_ALIASES: dict[str, list[str]] = {
    "trade_reference": [
        "Confirmation Reference",
        "Confirmation Ref",
        "Transaction Reference",
        "Trade Reference No",
        "Trade Reference",
        "Trade Reference Number",
        "Trade Ref",
        "Trade ID",
        "Our Reference",
        "Reference",
    ],
    "instrument": [
        "Instrument / Security",
        "Instrument/Security",
        "Security Description",
        "Financial Instrument",
        "Instrument Name",
        "Instrument",
        "Security",
    ],
    "instrument_name": ["Security Name", "Instrument Description"],
    "instrument_ticker": ["Ticker Symbol", "Ticker", "Symbol"],
    "instrument_isin": ["ISIN Code", "ISIN"],
    "counterparty": [
        "Counterparty Name",
        "Executing Broker",
        "Legal Entity",
        "Broker Name",
        "Counterparty",
        "Broker",
        "Client Name",
    ],
    "quantity": [
        "Nominal Quantity",
        "Number of Shares",
        "Quantity",
        "Units",
        "Nominal",
        "Shares",
        "Volume",
        "Size",
        "Qty",
    ],
    "price": [
        "Execution Price",
        "Price per Unit",
        "Trade Price",
        "Unit Price",
        "Price",
        "Rate",
    ],
    "currency": [
        "Settlement Currency",
        "Trade Currency",
        "Currency",
        "CCY",
    ],
    "trade_date": [
        "Transaction Date",
        "Execution Date",
        "Trade Date",
        "Trade Dt",
        "Dealt On",
        "Dealt",
    ],
    "settlement_date": [
        "Contractual Settlement Date",
        "Settlement Date",
        "Settlement Dt",
        "Settle Date",
        "Value Date",
        "Settlement",
    ],
    "transaction_type": [
        "Transaction Type",
        "Transaction",
        "Trade Type",
        "Direction",
        "Buy/Sell",
        "Action",
        "Side",
        "B/S",
    ],
}

_FALLBACK_REFERENCE_RE = REFERENCE_PATTERN


def _pattern_for_alias(alias: str) -> re.Pattern[str]:
    escaped = re.escape(alias)
    return re.compile(
        rf"^[ \t]*(?:[-*•]\s*)?{escaped}"
        rf"(?:\s*(?:No\.?|Number|#))?"
        rf"\s*(?:[:=]\s*|[–—-]\s+|\t+|\s{{2,}})"
        rf"(?P<value>[^\r\n]+)$",
        re.IGNORECASE | re.MULTILINE,
    )


def _find_labeled_values(text: str, aliases: list[str]) -> list[tuple[str, str]]:
    found: list[tuple[str, str]] = []
    for alias in sorted(aliases, key=len, reverse=True):
        pattern = _pattern_for_alias(alias)
        for match in pattern.finditer(text):
            value = match.group("value").strip().strip(";")
            if value:
                found.append((value, f"label:{alias}"))
    return found


def extract_raw_fields_from_text(
    text: str,
) -> tuple[dict[str, str], dict[str, str], dict[str, float], list[dict[str, str]]]:
    raw: dict[str, str] = {}
    sources: dict[str, str] = {}
    confidences: dict[str, float] = {}
    issues: list[dict[str, str]] = []

    for field, aliases in LABEL_ALIASES.items():
        matches = _find_labeled_values(text, aliases)
        if not matches:
            continue
        unique_values: list[str] = []
        for value, _ in matches:
            if value not in unique_values:
                unique_values.append(value)
        value, source = matches[0]
        if len(unique_values) > 1:
            issues.append(
                {
                    "field": field,
                    "code": "multiple_values",
                    "message": (
                        f"Multiple values found for {field}: "
                        f"{unique_values[:3]}; using first value"
                    ),
                }
            )
            confidences[field] = 75.0
        else:
            confidences[field] = 95.0
        raw[field] = value
        sources[field] = source

    return raw, sources, confidences, issues


def extract_fields_from_text(
    text: str,
    *,
    hints: dict[str, str] | None = None,
    default_confidence: float = 95.0,
) -> ExtractionResult:
    raw, sources, confidences, issues = extract_raw_fields_from_text(text)
    hints = {key: value for key, value in (hints or {}).items() if value}

    nlp_hints = analyze_text(text)
    for warning in nlp_hints.warnings:
        issues.append({"field": "document", "code": "nlp_warning", "message": warning})

    # Instrument ISIN fallback from spaCy custom entity component.
    if "instrument_isin" not in raw and "instrument" not in raw:
        if len(nlp_hints.isins) == 1:
            raw["instrument_isin"] = nlp_hints.isins[0]
            sources["instrument_isin"] = "nlp:isin"
            confidences["instrument_isin"] = 85.0
        elif len(nlp_hints.isins) > 1:
            issues.append(
                {
                    "field": "instrument_isin",
                    "code": "ambiguous_isin",
                    "message": (
                        f"Multiple ISIN candidates detected by NLP: {nlp_hints.isins}"
                    ),
                }
            )

    # Trade reference fallback from email hints or conservative reference pattern.
    if "trade_reference" not in raw:
        if hints.get("trade_reference"):
            raw["trade_reference"] = hints["trade_reference"]
            sources["trade_reference"] = "hint:trade_reference"
            confidences["trade_reference"] = 70.0
        else:
            found_refs = {
                match.group(1).upper()
                for match in _FALLBACK_REFERENCE_RE.finditer(text)
            }
            if len(found_refs) == 1:
                raw["trade_reference"] = next(iter(found_refs))
                sources["trade_reference"] = "pattern:trade_reference"
                confidences["trade_reference"] = 70.0
            elif len(found_refs) > 1:
                issues.append(
                    {
                        "field": "trade_reference",
                        "code": "ambiguous_trade_reference",
                        "message": (
                            "Multiple reference-like tokens detected: "
                            f"{sorted(found_refs)[:5]}"
                        ),
                    }
                )

    # Counterparty fallback from explicit hints or unique NLP organisation.
    if "counterparty" not in raw:
        if hints.get("counterparty"):
            raw["counterparty"] = hints["counterparty"]
            sources["counterparty"] = "hint:counterparty"
            confidences["counterparty"] = 65.0
        elif len(nlp_hints.organizations) == 1:
            raw["counterparty"] = nlp_hints.organizations[0]
            sources["counterparty"] = "nlp:org_fallback"
            confidences["counterparty"] = 60.0
        elif len(nlp_hints.organizations) > 1:
            issues.append(
                {
                    "field": "counterparty",
                    "code": "ambiguous_counterparty",
                    "message": (
                        "Multiple organisation candidates detected without a "
                        f"labelled counterparty: {nlp_hints.organizations[:5]}"
                    ),
                }
            )

    # Keep labelled confidence when present, otherwise parser default.
    final_confidences = {
        key: min(confidences.get(key, default_confidence), default_confidence)
        for key in raw
    }
    return normalize_extraction(
        raw,
        sources=sources,
        confidences=final_confidences,
        default_confidence=default_confidence,
        extra_issues=issues,
    )


def normalize_swift_extraction(
    raw: dict[str, Any],
    sources: dict[str, str],
    *,
    warnings: list[str] | None = None,
) -> ExtractionResult:
    issues = [
        {"field": "document", "code": "swift_warning", "message": warning}
        for warning in (warnings or [])
    ]
    return normalize_extraction(
        raw,
        sources=sources,
        confidences={key: 98.0 for key in raw},
        default_confidence=98.0,
        extra_issues=issues,
    )
