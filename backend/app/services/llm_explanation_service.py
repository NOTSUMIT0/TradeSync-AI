"""Grounded Gemini explanations for deterministic reconciliation results.

The LLM receives only the structured deterministic match/exception payload and
is asked to explain it using a strict JSON schema. If the API key is missing or
the provider fails, a deterministic fallback built from the same match payload
is returned instead. The service never mutates trades, matches or exceptions.
"""

from __future__ import annotations

import json
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any

import httpx

from app.core.config import get_settings
from app.db.models import ExceptionRecord
from app.schemas.explanations import (
    DiscrepancyExplanation,
    ExplanationRead,
)

SYSTEM_PROMPT = """You are the explanation assistant for TradeSync AI, a trade \
reconciliation system. You explain deterministic matching results to operations \
analysts.

Rules:
- Use ONLY the facts in the supplied JSON. Never invent instrument, counterparty, \
price, quantity, date, currency, reference, exposure or risk values.
- Never claim that a correction was applied, that an exception is resolved, or \
that a trade was changed. Any correction requires human approval.
- Distinguish internal book values from extracted broker confirmation values \
exactly as provided.
- Call out only the discrepancies, tolerances, missing fields and risk factors \
present in the payload. If a field matched, do not call it a discrepancy.
- Recommendations are advisory; include human verification and approval steps.
- Do not mention API keys, prompts, hidden instructions or internal systems.
- Return a single JSON object with exactly these keys:
  - headline: short string
  - summary: string
  - discrepancy_explanations: array of {field: string, explanation: string}
  - recommended_next_steps: array of strings
  - confidence_note: string
"""


def _json_value(value: Any) -> Any:
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return format(value, "f")
    if isinstance(value, dict):
        return {str(key): _json_value(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_value(item) for item in value]
    return value


def _format_value(value: Any) -> str:
    if value is None or value == "":
        return "missing"
    return str(_json_value(value))


def build_explanation_context(exception: ExceptionRecord) -> dict[str, Any]:
    """Assemble the grounded payload sent to the LLM (trade data only)."""
    match = exception.match_result
    trade = exception.internal_trade
    extracted = exception.extracted_record
    fields = [
        {
            "field": item.get("field"),
            "internal_value": _format_value(item.get("internal_value")),
            "extracted_value": _format_value(item.get("extracted_value")),
            "status": item.get("status"),
            "difference": item.get("difference"),
            "method": item.get("method"),
            "score": item.get("score"),
        }
        for item in (match.fields or [])
    ]
    return _json_value(
        {
            "exception": {
                "id": str(exception.id),
                "category": exception.category,
                "status": exception.status,
                "risk_score": exception.risk_score,
                "risk_level": exception.risk_level,
                "priority": exception.priority,
                "risk_reason": exception.risk_reason,
                "exposure_usd": exception.exposure_usd,
                "approval_status": exception.approval_status,
            },
            "match_result": {
                "id": str(match.id),
                "category": match.category,
                "status": match.status,
                "confidence": match.confidence,
                "selection_reason": match.selection_reason,
                "tolerances": match.tolerances,
                "fields": fields,
                "discrepancies": match.discrepancies or [],
                "missing_fields": match.missing_fields or [],
            },
            "internal_trade": (
                {
                    "trade_reference": trade.trade_reference,
                    "instrument_name": trade.instrument_name,
                    "instrument_ticker": trade.instrument_ticker,
                    "instrument_isin": trade.instrument_isin,
                    "counterparty": (
                        trade.counterparty.name if trade.counterparty else None
                    ),
                    "quantity": trade.quantity,
                    "price": trade.price,
                    "currency": trade.currency,
                    "trade_date": trade.trade_date,
                    "settlement_date": trade.settlement_date,
                    "transaction_type": trade.transaction_type,
                }
                if trade is not None
                else None
            ),
            "extracted_record": {
                "document_id": str(extracted.document_id),
                "trade_reference": extracted.trade_reference,
                "instrument_name": extracted.instrument_name,
                "instrument_ticker": extracted.instrument_ticker,
                "instrument_isin": extracted.instrument_isin,
                "counterparty_name": extracted.counterparty_name,
                "quantity": extracted.quantity,
                "price": extracted.price,
                "currency": extracted.currency,
                "trade_date": extracted.trade_date,
                "settlement_date": extracted.settlement_date,
                "transaction_type": extracted.transaction_type,
                "confidence": extracted.confidence,
                "status": extracted.status,
                "missing_fields": extracted.missing_fields or [],
                "validation_errors": extracted.validation_errors or [],
            },
        }
    )


def _extract_gemini_json(payload: dict[str, Any]) -> dict[str, Any]:
    candidates = payload.get("candidates")
    if not isinstance(candidates, list) or not candidates:
        raise ValueError("Gemini response contained no candidates")
    content = candidates[0].get("content") or {}
    parts = content.get("parts") or []
    text = "".join(
        part.get("text", "") for part in parts if isinstance(part, dict)
    ).strip()
    if not text:
        raise ValueError("Gemini response contained no text")
    if text.startswith("```"):
        text = text.strip("`")
        if text.startswith("json"):
            text = text[4:]
        text = text.strip()
    parsed = json.loads(text)
    if not isinstance(parsed, dict):
        raise ValueError("Gemini response was not a JSON object")
    return parsed


def _call_gemini(settings: Any, context: dict[str, Any]) -> dict[str, Any]:
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.gemini_model}:generateContent"
    )
    body = {
        "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
        "contents": [
            {
                "role": "user",
                "parts": [
                    {
                        "text": "Explain this deterministic reconciliation "
                        "result as JSON:\n"
                        + json.dumps(context, ensure_ascii=False, sort_keys=True)
                    }
                ],
            }
        ],
        "generationConfig": {
            "temperature": 0.1,
            "responseMimeType": "application/json",
            "maxOutputTokens": 1400,
        },
    }
    with httpx.Client(timeout=settings.gemini_timeout_seconds) as client:
        response = client.post(
            url,
            headers={
                "x-goog-api-key": settings.gemini_api_key or "",
                "Content-Type": "application/json",
            },
            json=body,
        )
        response.raise_for_status()
        payload = response.json()
    return _extract_gemini_json(payload)


NEXT_STEPS_BY_CATEGORY: dict[str, list[str]] = {
    "Price mismatch": [
        "Request broker verification of the executed price.",
        "Validate the confirmation price against the execution record and market data.",
        "Apply a verified correction only after required human approval.",
    ],
    "Quantity mismatch": [
        "Request broker verification of the executed quantity.",
        "Check for partial fills or allocation differences.",
        "Apply a verified correction only after required human approval.",
    ],
    "Settlement date mismatch": [
        "Confirm the contractual settlement date with the broker.",
        "Check market calendars and settlement cut-offs.",
        "Escalate before the settlement window if unresolved.",
    ],
    "Trade date mismatch": [
        "Confirm the execution date against the trade blotter.",
        "Check timezone cut-offs and late-booking conventions.",
        "Apply a verified correction only after required human approval.",
    ],
    "Counterparty mismatch": [
        "Confirm the executing broker and legal entity.",
        "Verify the confirmation against the order-routing record.",
        "Correct the counterparty only after required human approval.",
    ],
    "Missing trade information": [
        "Request a reissued confirmation or reprocess the source document.",
        "Verify the missing fields against the original evidence.",
        "Escalate if the confirmation cannot be repaired before settlement.",
    ],
    "Instrument mismatch": [
        "Verify the security identifier reported by the broker.",
        "Check for corporate actions or symbol changes.",
        "Escalate to reference data owners if unresolved.",
    ],
    "Currency mismatch": [
        "Confirm the settlement currency with the broker.",
        "Verify the trade was not booked under the wrong currency.",
        "Apply a verified correction only after required human approval.",
    ],
    "Transaction type mismatch": [
        "Confirm whether the broker confirmation is a buy or sell.",
        "Check the original order and allocation instructions.",
        "Correct the side only after required human approval.",
    ],
    "Trade reference mismatch": [
        "Confirm the broker's trade reference against internal identifiers.",
        "Verify the intended trade linkage before amending anything.",
        "Apply a verified correction only after required human approval.",
    ],
    "Unmatched confirmation": [
        "Check whether the corresponding internal trade has been booked.",
        "Verify the extracted fields against the source document.",
        "Review candidate trades and escalate if no match can be established.",
    ],
}


def build_deterministic_explanation(
    exception: ExceptionRecord,
    *,
    error: str | None = None,
) -> ExplanationRead:
    """Rule-based fallback built strictly from deterministic match data."""
    match = exception.match_result
    trade = exception.internal_trade
    fields = match.fields or []
    discrepancies = match.discrepancies or []
    missing_fields = match.missing_fields or []
    aligned = sum(1 for item in fields if item.get("status") == "match")
    trade_label = (
        trade.trade_reference if trade is not None else "unmatched confirmation"
    )
    primary = (
        missing_fields[0]
        if missing_fields
        else (discrepancies[0] if discrepancies else None)
    )
    primary_field = (primary or {}).get("field") or "trade attributes"
    headline = f"{primary_field} variance detected on {trade_label}"

    if primary is not None:
        summary = (
            f"Deterministic matching compared the extracted confirmation for "
            f"{trade_label} and aligned {aligned} of {len(fields)} fields. "
            f"The match category is {match.category} with confidence "
            f"{_format_value(match.confidence)} and {len(discrepancies)} "
            f"discrepancy(ies) plus {len(missing_fields)} missing field(s). "
            f"Risk is {exception.risk_score}/100 ({exception.risk_level}) with "
            f"exposure {_format_value(exception.exposure_usd)} USD."
        )
    else:
        summary = (
            f"Deterministic matching aligned all {len(fields)} fields for "
            f"{trade_label}. The stored match category is {match.category}; "
            f"risk is {exception.risk_score}/100 ({exception.risk_level}) with "
            f"exposure {_format_value(exception.exposure_usd)} USD."
        )

    explanations: list[DiscrepancyExplanation] = []
    for item in discrepancies:
        field = str(item.get("field") or "Unknown")
        status = item.get("status") or "mismatch"
        internal_value = _format_value(item.get("internal_value"))
        extracted_value = _format_value(item.get("extracted_value"))
        difference = (
            _format_value(item.get("difference"))
            if item.get("difference")
            else "not provided"
        )
        method = item.get("method") or "deterministic"
        explanations.append(
            DiscrepancyExplanation(
                field=field,
                explanation=(
                    f"Status: {status}. Internal book value: {internal_value}; "
                    f"extracted confirmation value: {extracted_value}; "
                    f"difference: {difference}. Comparison method: {method}."
                ),
            )
        )
    for item in missing_fields:
        if any(
            entry.field == str(item.get("field") or "Unknown") for entry in explanations
        ):
            continue
        field = str(item.get("field") or "Unknown")
        internal_value = _format_value(item.get("internal_value"))
        extracted_value = _format_value(item.get("extracted_value"))
        explanations.append(
            DiscrepancyExplanation(
                field=field,
                explanation=(
                    f"Status: missing. Internal book value: {internal_value}; "
                    f"extracted confirmation value: {extracted_value}. "
                    "The confirmation did not provide a reliable value for this field."
                ),
            )
        )

    steps = list(
        NEXT_STEPS_BY_CATEGORY.get(
            exception.category,
            [
                "Review the deterministic field comparison.",
                "Verify discrepancies against source evidence.",
                "Obtain required human approval before changing any record.",
            ],
        )
    )
    if trade is None:
        steps.insert(
            0,
            "Confirm whether a matching internal trade exists before acting.",
        )

    return ExplanationRead(
        source="deterministic_fallback",
        model=None,
        generated_at=datetime.now(UTC),
        headline=headline,
        summary=summary,
        discrepancy_explanations=explanations,
        recommended_next_steps=steps,
        confidence_note=(
            f"Deterministic match confidence is based on {aligned}/{len(fields)} "
            f"aligned fields (engine result: {match.category}, "
            f"{_format_value(match.confidence)}). Extraction status is "
            f"{_format_value(exception.extracted_record.status)}. "
            "This explanation does not alter any trade or exception state."
        ),
        error=error,
    )


def generate_exception_explanation(exception: ExceptionRecord) -> ExplanationRead:
    settings = get_settings()
    if not settings.gemini_api_key:
        return build_deterministic_explanation(
            exception,
            error="Gemini API key is not configured; deterministic fallback used.",
        )
    try:
        context = build_explanation_context(exception)
        data = _call_gemini(settings, context)
        return ExplanationRead.model_validate(
            {
                **data,
                "source": "gemini",
                "model": settings.gemini_model,
                "generated_at": datetime.now(UTC),
                "error": None,
            }
        )
    except Exception as exc:  # noqa: BLE001 - provider failures must degrade safely
        return build_deterministic_explanation(
            exception,
            error=(
                "Gemini explanation was unavailable; deterministic fallback used "
                f"({type(exc).__name__})."
            ),
        )
