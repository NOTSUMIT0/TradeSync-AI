"""Normalization and validation helpers for extracted trade fields."""

from __future__ import annotations

import re
import unicodedata
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from typing import Any

from app.models.enums import ExtractionStatus
from app.services.extraction.types import ExtractionResult

REQUIRED_FIELDS = [
    "trade_reference",
    "instrument",
    "counterparty",
    "quantity",
    "price",
    "currency",
    "trade_date",
    "settlement_date",
    "transaction_type",
]

FIELD_WEIGHTS: dict[str, int] = {
    "trade_reference": 12,
    "instrument": 15,
    "counterparty": 12,
    "quantity": 12,
    "price": 12,
    "currency": 9,
    "trade_date": 8,
    "settlement_date": 8,
    "transaction_type": 12,
}

RAW_FIELD_KEYS = [
    "trade_reference",
    "instrument",
    "instrument_name",
    "instrument_ticker",
    "instrument_isin",
    "counterparty",
    "quantity",
    "price",
    "currency",
    "trade_date",
    "settlement_date",
    "transaction_type",
]

ISIN_PATTERN = re.compile(r"\b([A-Z]{2}[A-Z0-9]{9}\d)\b")
# References require an explicit separator (or digits after a known prefix) so
# prose words such as "Trade" or "Reference" are never mistaken for identifiers.
REFERENCE_PATTERN = re.compile(
    r"\b("
    r"(?:(?:TRD|TRADE|TR|CONF|REF)[-_/][A-Z0-9]{2,}"
    r"|(?:TRD|CONF|REF)[0-9][A-Z0-9]{2,})"
    r"(?:[-_/][A-Z0-9]+)*"
    r")\b",
    re.IGNORECASE,
)
TICKER_PATTERN = re.compile(r"^[A-Z0-9][A-Z0-9.\-]{0,11}$")
CURRENCY_PATTERN = re.compile(r"^[A-Z]{3}$")

CURRENCY_SYMBOLS = {
    "$": "USD",
    "US$": "USD",
    "€": "EUR",
    "£": "GBP",
    "¥": "JPY",
}

TRANSACTION_MAP = {
    "buy": "Buy",
    "b": "Buy",
    "buyi": "Buy",
    "buyr": "Buy",
    "bought": "Buy",
    "purchase": "Buy",
    "sell": "Sell",
    "s": "Sell",
    "selli": "Sell",
    "sellr": "Sell",
    "sold": "Sell",
    "sale": "Sell",
}

MONTH_FORMATS = (
    "%d %b %Y",
    "%d %B %Y",
    "%d-%b-%Y",
    "%d-%B-%Y",
    "%d %b, %Y",
    "%d %B, %Y",
    "%b %d, %Y",
    "%B %d, %Y",
    "%d %b %y",
    "%d-%b-%y",
)


def clean_raw_value(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.date().isoformat()
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, Decimal):
        return format(value, "f")
    if isinstance(value, bool):
        return str(value)
    text = unicodedata.normalize("NFKC", str(value))
    text = re.sub(r"\s+", " ", text).strip()
    return text or None


def clean_raw_map(raw: dict[str, Any]) -> dict[str, str | None]:
    return {key: clean_raw_value(raw.get(key)) for key in RAW_FIELD_KEYS}


def is_valid_isin(isin: str) -> bool:
    if not re.fullmatch(r"[A-Z]{2}[A-Z0-9]{9}\d", isin):
        return False
    expanded = "".join(str(int(char, 36)) for char in isin)
    total = 0
    double = False
    for char in reversed(expanded):
        digit = int(char)
        if double:
            digit *= 2
            if digit > 9:
                digit -= 9
        total += digit
        double = not double
    return total % 10 == 0


def parse_decimal_value(raw: Any) -> Decimal:
    """Parse a financial value without ever using binary floating point."""
    if raw is None:
        raise ValueError("Empty numeric value")
    text = unicodedata.normalize("NFKC", str(raw)).strip()
    if not text:
        raise ValueError("Empty numeric value")
    if text.startswith("(") and text.endswith(")"):
        raise ValueError("Negative/parenthesised value is not allowed")

    # Strip currency symbols and ISO currency codes before validating digits.
    text = re.sub(
        r"^(?:USD|EUR|GBP|JPY|CHF)(?=[0-9])",
        "",
        text,
        flags=re.IGNORECASE,
    )
    text = re.sub(
        r"\b(?:USD|EUR|GBP|JPY|CHF)\b",
        "",
        text,
        flags=re.IGNORECASE,
    )
    text = re.sub(r"(?<=[0-9])(?:USD|EUR|GBP|JPY|CHF)$", "", text)
    for symbol in ("US$", "$", "€", "£", "¥"):
        text = text.replace(symbol, "")
    text = text.replace("%", " ").strip()
    if not text:
        raise ValueError("No numeric value found")
    if not re.fullmatch(r"[+-]?[0-9][0-9.,\s'’]*", text):
        raise ValueError(f"Malformed numeric value '{raw}'")

    text = re.sub(r"[\s'’]", "", text)
    if text.startswith("+"):
        text = text[1:]

    if "," in text and "." in text:
        if text.rfind(",") > text.rfind("."):
            text = text.replace(".", "").replace(",", ".")
        else:
            text = text.replace(",", "")
    elif "," in text:
        if re.fullmatch(r"[+-]?\d{1,3}(,\d{3})+", text):
            text = text.replace(",", "")
        elif text.count(",") == 1:
            whole, fractional = text.split(",")
            if len(fractional) <= 3:
                text = f"{whole}.{fractional}"
            else:
                raise ValueError(f"Malformed numeric value '{raw}'")
        else:
            raise ValueError(f"Malformed numeric value '{raw}'")
    elif "." in text:
        if text.count(".") == 1:
            whole, fractional = text.split(".")
            if fractional == "":
                raise ValueError(f"Malformed numeric value '{raw}'")
        elif re.fullmatch(r"[+-]?\d{1,3}(\.\d{3})+", text):
            text = text.replace(".", "")
        else:
            raise ValueError(f"Malformed numeric value '{raw}'")

    try:
        value = Decimal(text)
    except InvalidOperation as exc:
        raise ValueError(f"Malformed numeric value '{raw}'") from exc
    if not value.is_finite():
        raise ValueError(f"Non-finite numeric value '{raw}'")
    return value


def extract_currency_hint(raw: Any) -> str | None:
    if raw is None:
        return None
    text = unicodedata.normalize("NFKC", str(raw)).strip()
    for symbol in ("US$", "$", "€", "£", "¥"):
        if symbol in text:
            return CURRENCY_SYMBOLS[symbol]
    match = re.search(r"\b(USD|EUR|GBP|JPY|CHF|[A-Z]{3})\b", text)
    if match:
        code = match.group(1).upper()
        if code not in {"UNIT", "FAMT", "PRCT", "SETT", "TRAD", "AMOR"}:
            return code
    return None


def parse_currency_value(raw: Any) -> str:
    if raw is None:
        raise ValueError("Empty currency value")
    text = unicodedata.normalize("NFKC", str(raw)).strip()
    if text in CURRENCY_SYMBOLS:
        return CURRENCY_SYMBOLS[text]
    if text.upper() in {"US DOLLAR", "DOLLAR", "US DOLLARS"}:
        return "USD"
    if text.upper() in {"EURO", "EUROS"}:
        return "EUR"
    if text.upper().startswith("£"):
        return "GBP"
    match = re.search(r"\b([A-Za-z]{3})\b", text)
    if not match:
        raise ValueError(f"Malformed currency value '{raw}'")
    code = match.group(1).upper()
    if not CURRENCY_PATTERN.fullmatch(code):
        raise ValueError(f"Malformed currency value '{raw}'")
    return code


def parse_transaction_type(raw: Any) -> str:
    if raw is None:
        raise ValueError("Empty transaction type")
    cleaned = re.sub(r"[^a-z]", "", str(raw).casefold())
    if cleaned in TRANSACTION_MAP:
        return TRANSACTION_MAP[cleaned]
    raise ValueError(f"Unrecognised transaction type '{raw}'")


def parse_date_value(raw: Any) -> tuple[date | None, str | None, str | None]:
    """Return (date, issue_code, message). Ambiguous dates are never guessed."""
    if raw is None:
        return None, None, None
    text = unicodedata.normalize("NFKC", str(raw)).strip()
    if not text:
        return None, None, None
    if "/" in text and re.match(r"^\d{8}/", text):
        text = text.split("/", 1)[0]

    if re.fullmatch(r"\d{8}", text):
        try:
            return datetime.strptime(text, "%Y%m%d").date(), None, None
        except ValueError:
            return None, "malformed_date", f"Malformed date '{raw}'"

    iso_match = re.fullmatch(r"(\d{4})[-/](\d{1,2})[-/](\d{1,2})", text)
    if iso_match:
        year, month, day = (int(part) for part in iso_match.groups())
        try:
            return date(year, month, day), None, None
        except ValueError:
            return None, "malformed_date", f"Malformed date '{raw}'"

    numeric_match = re.fullmatch(r"(\d{1,2})[./-](\d{1,2})[./-](\d{4})", text)
    if numeric_match:
        first, second, year = (int(part) for part in numeric_match.groups())
        if first > 12 and second <= 12:
            day, month = first, second
        elif second > 12 and first <= 12:
            day, month = second, first
        elif first == second:
            day, month = first, second
        else:
            return (
                None,
                "ambiguous_date",
                f"Ambiguous date '{raw}': both day-first and month-first "
                "interpretations are possible",
            )
        try:
            return date(year, month, day), None, None
        except ValueError:
            return None, "malformed_date", f"Malformed date '{raw}'"

    for fmt in MONTH_FORMATS:
        try:
            return datetime.strptime(text.title(), fmt).date(), None, None
        except ValueError:
            continue
    return None, "malformed_date", f"Malformed or unrecognised date '{raw}'"


def parse_instrument_text(raw: str | None) -> dict[str, str | None]:
    if not raw:
        return {"name": None, "ticker": None, "isin": None}
    text = unicodedata.normalize("NFKC", raw).strip()
    isin_match = ISIN_PATTERN.search(text.upper())
    isin = isin_match.group(1) if isin_match else None
    work = text
    if isin_match:
        # Remove the matched ISIN from the original-case text.
        match_in_original = re.search(re.escape(isin_match.group(1)), text.upper())
        if match_in_original:
            work = text[: match_in_original.start()] + text[match_in_original.end() :]
        work = re.sub(r"(?i)\bISIN(?:\s*[:#-])?", "", work)

    ticker = None
    ticker_match = re.search(r"\(([A-Za-z][A-Za-z0-9.\-]{0,11})\)", work)
    if ticker_match:
        ticker = ticker_match.group(1).upper()
        work = work[: ticker_match.start()] + " " + work[ticker_match.end() :]

    name = re.sub(r"\s+", " ", work).strip()
    name = re.sub(r"^[\s,;|/:.\-]+", "", name)
    name = re.sub(r"[\s,;|/:.\-]+$", "", name)

    if not isin and not ticker and not name:
        return {"name": None, "ticker": None, "isin": None}

    single_token = name.upper() if name else ""
    if (
        not ticker
        and single_token
        and " " not in single_token
        and single_token.isupper()
        and TICKER_PATTERN.fullmatch(single_token)
        and not isin
    ):
        ticker = single_token
        name = None

    if not name and ticker and not isin:
        name = ticker
    return {
        "name": name or None,
        "ticker": ticker or None,
        "isin": isin or None,
    }


def normalize_extraction(
    raw_input: dict[str, Any],
    *,
    sources: dict[str, str] | None = None,
    confidences: dict[str, float] | None = None,
    default_confidence: float = 95.0,
    extra_issues: list[dict[str, str]] | None = None,
) -> ExtractionResult:
    raw = clean_raw_map(raw_input)
    sources = {key: value for key, value in (sources or {}).items() if value}
    confidences = confidences or {}
    issues: list[dict[str, str]] = list(extra_issues or [])
    validation_errors: list[str] = []

    def base_conf(key: str, fallback: float | None = None) -> float:
        return float(
            confidences.get(key, default_confidence if fallback is None else fallback)
        )

    normalized: dict[str, Any] = {
        "trade_reference": None,
        "instrument_name": None,
        "instrument_ticker": None,
        "instrument_isin": None,
        "counterparty_name": None,
        "quantity": None,
        "price": None,
        "currency": None,
        "trade_date": None,
        "settlement_date": None,
        "transaction_type": None,
    }
    field_confidences: dict[str, float] = {field: 0.0 for field in REQUIRED_FIELDS}
    field_sources: dict[str, str] = {}

    def add_issue(field: str, code: str, message: str) -> None:
        issues.append({"field": field, "code": code, "message": message})
        validation_errors.append(f"{field}: {message}")

    # --- Trade reference -------------------------------------------------
    if raw.get("trade_reference"):
        reference = " ".join(raw["trade_reference"].split()).upper()
        if len(reference) > 128:
            add_issue(
                "trade_reference",
                "malformed_trade_reference",
                "trade reference exceeds 128 characters",
            )
        else:
            normalized["trade_reference"] = reference
            field_confidences["trade_reference"] = base_conf("trade_reference")
            field_sources["trade_reference"] = sources.get(
                "trade_reference", "extracted"
            )

    # --- Instrument ------------------------------------------------------
    instrument_raw = raw.get("instrument")
    parsed_instrument = parse_instrument_text(instrument_raw)
    name = parsed_instrument["name"]
    ticker = parsed_instrument["ticker"]
    isin = parsed_instrument["isin"]

    if raw.get("instrument_name"):
        name = raw["instrument_name"]
        if not ticker and not raw.get("instrument_ticker"):
            parsed_name = parse_instrument_text(raw["instrument_name"])
            if parsed_name["ticker"] and "(" in raw["instrument_name"]:
                ticker = parsed_name["ticker"]
    if raw.get("instrument_ticker"):
        ticker = raw["instrument_ticker"].strip().upper()
    if raw.get("instrument_isin"):
        isin = raw["instrument_isin"].strip().upper()

    if isin:
        if not is_valid_isin(isin):
            add_issue(
                "instrument_isin",
                "invalid_isin",
                f"malformed or invalid ISIN '{isin}'",
            )
            isin = None
    if ticker and not TICKER_PATTERN.fullmatch(ticker):
        add_issue(
            "instrument_ticker",
            "invalid_ticker",
            f"malformed ticker '{ticker}'",
        )
        ticker = None

    normalized["instrument_name"] = name or None
    normalized["instrument_ticker"] = ticker or None
    normalized["instrument_isin"] = isin or None

    if name or ticker or isin:
        component_confidences = []
        for raw_key, present in (
            ("instrument", bool(instrument_raw) and name),
            ("instrument_name", bool(raw.get("instrument_name")) and name),
            ("instrument_ticker", bool(raw.get("instrument_ticker")) and ticker),
            ("instrument_isin", bool(raw.get("instrument_isin")) and isin),
        ):
            if present:
                component_confidences.append(base_conf(raw_key))
        if not component_confidences:
            component_confidences.append(base_conf("instrument"))
        field_confidences["instrument"] = max(component_confidences)
        primary_source = None
        for raw_key in (
            "instrument",
            "instrument_name",
            "instrument_isin",
            "instrument_ticker",
        ):
            if sources.get(raw_key):
                primary_source = sources[raw_key]
                break
        field_sources["instrument"] = primary_source or "extracted"
        for key, value in (
            ("instrument_name", name),
            ("instrument_ticker", ticker),
            ("instrument_isin", isin),
        ):
            field_confidences[key] = base_conf(key) if value else 0.0

    # --- Counterparty ----------------------------------------------------
    if raw.get("counterparty"):
        counterparty = " ".join(raw["counterparty"].split()).strip(" ,;")
        if len(counterparty) > 255:
            add_issue(
                "counterparty",
                "malformed_counterparty",
                "counterparty exceeds 255 characters",
            )
        else:
            normalized["counterparty_name"] = counterparty
            field_confidences["counterparty"] = base_conf("counterparty")
            field_sources["counterparty"] = sources.get("counterparty", "extracted")

    # --- Quantity --------------------------------------------------------
    if raw.get("quantity"):
        try:
            quantity = parse_decimal_value(raw["quantity"])
            if quantity <= 0:
                raise ValueError("quantity must be greater than zero")
            normalized["quantity"] = quantity
            field_confidences["quantity"] = base_conf("quantity")
            field_sources["quantity"] = sources.get("quantity", "extracted")
        except ValueError as exc:
            add_issue("quantity", "malformed_quantity", str(exc))

    # --- Price -----------------------------------------------------------
    price_currency_hint = extract_currency_hint(raw.get("price"))
    if raw.get("price"):
        try:
            price = parse_decimal_value(raw["price"])
            if price <= 0:
                raise ValueError("price must be greater than zero")
            normalized["price"] = price
            field_confidences["price"] = base_conf("price")
            field_sources["price"] = sources.get("price", "extracted")
        except ValueError as exc:
            add_issue("price", "malformed_price", str(exc))

    # --- Currency --------------------------------------------------------
    if raw.get("currency"):
        try:
            code = parse_currency_value(raw["currency"])
            normalized["currency"] = code
            field_confidences["currency"] = base_conf("currency")
            field_sources["currency"] = sources.get("currency", "extracted")
        except ValueError as exc:
            add_issue("currency", "malformed_currency", str(exc))
    else:
        quantity_hint = extract_currency_hint(raw.get("quantity"))
        hint = price_currency_hint or quantity_hint
        if hint:
            normalized["currency"] = hint
            field_confidences["currency"] = min(base_conf("price"), 80.0)
            field_sources["currency"] = "inferred:currency_from_amount"
            issues.append(
                {
                    "field": "currency",
                    "code": "inferred_currency",
                    "message": f"Currency inferred as {hint} from amount format",
                }
            )

    # --- Dates -----------------------------------------------------------
    for field in ("trade_date", "settlement_date"):
        if raw.get(field):
            parsed_date, code, message = parse_date_value(raw[field])
            if parsed_date is not None:
                normalized[field] = parsed_date
                field_confidences[field] = base_conf(field)
                field_sources[field] = sources.get(field, "extracted")
            else:
                add_issue(field, code or "malformed_date", message or "Invalid date")

    # --- Transaction type ------------------------------------------------
    if raw.get("transaction_type"):
        try:
            transaction_type = parse_transaction_type(raw["transaction_type"])
            normalized["transaction_type"] = transaction_type
            field_confidences["transaction_type"] = base_conf("transaction_type")
            field_sources["transaction_type"] = sources.get(
                "transaction_type", "extracted"
            )
        except ValueError as exc:
            add_issue("transaction_type", "malformed_transaction_type", str(exc))

    if (
        normalized["trade_date"] is not None
        and normalized["settlement_date"] is not None
        and normalized["settlement_date"] < normalized["trade_date"]
    ):
        add_issue(
            "settlement_date",
            "settlement_before_trade_date",
            "settlement date must be on or after trade date",
        )

    # --- Mandatory-field validation -------------------------------------
    missing_fields: list[str] = []
    for field in REQUIRED_FIELDS:
        if field == "instrument":
            present = bool(
                normalized["instrument_name"]
                or normalized["instrument_ticker"]
                or normalized["instrument_isin"]
            )
        elif field == "counterparty":
            present = bool(normalized["counterparty_name"])
        else:
            present = normalized.get(field) is not None
        if not present:
            missing_fields.append(field)
            field_confidences[field] = 0.0
            field_sources.setdefault(field, "missing")

    weighted_total = Decimal("0")
    for field, weight in FIELD_WEIGHTS.items():
        weighted_total += Decimal(str(field_confidences.get(field, 0.0))) * Decimal(
            weight
        )
    overall = (weighted_total / Decimal("100")).quantize(Decimal("0.01"))

    if missing_fields:
        status = ExtractionStatus.INCOMPLETE.value
    elif validation_errors:
        status = ExtractionStatus.INVALID.value
    else:
        status = ExtractionStatus.VALID.value

    return ExtractionResult(
        normalized=normalized,
        field_confidences=field_confidences,
        field_sources=field_sources,
        raw_fields=raw,
        issues=issues,
        missing_fields=missing_fields,
        validation_errors=validation_errors,
        confidence=overall,
        status=status,
    )


def combined_issues(
    existing: list[dict[str, str]], new: list[dict[str, str]]
) -> list[dict[str, str]]:
    return [*existing, *new]
