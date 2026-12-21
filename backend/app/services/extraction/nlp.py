"""spaCy-backed lightweight entity hints for unstructured trade documents."""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from app.core.config import get_settings

try:  # spaCy is a declared dependency, but keep imports defensive.
    import spacy
    from spacy.language import Language
    from spacy.tokens import Span
except Exception:  # pragma: no cover - only when spaCy is unavailable
    spacy = None  # type: ignore[assignment]
    Language = None  # type: ignore[assignment]
    Span = None  # type: ignore[assignment]

ISIN_RE = re.compile(r"\b[A-Z]{2}[A-Z0-9]{9}\d\b")
MONEY_RE = re.compile(
    r"(?:\b(?:USD|EUR|GBP|JPY|CHF)\s*\d[\d,]*(?:\.\d+)?|[$€£¥]\s*\d[\d,]*(?:\.\d+)?)"
)
DATE_RE = re.compile(r"\b(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})\b")
ORG_RE = re.compile(
    r"\b(?:[A-Z][A-Za-z0-9&.,'\-]+\s+){0,5}"
    r"(?:Inc\.?|Ltd\.?|Limited|PLC|LLC|Corp\.?|Corporation|SE|AG|NV|"
    r"Group|Holdings|Bank)\b"
)


@dataclass
class NlpHints:
    isins: list[str] = field(default_factory=list)
    organizations: list[str] = field(default_factory=list)
    moneys: list[str] = field(default_factory=list)
    dates: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)


def _unique(items: list[str]) -> list[str]:
    seen: set[str] = set()
    ordered: list[str] = []
    for item in items:
        cleaned = " ".join(item.split()).strip(" ,;")
        if cleaned and cleaned not in seen:
            seen.add(cleaned)
            ordered.append(cleaned)
    return ordered


if spacy is not None and Language is not None and Span is not None:

    @Language.component("tradesync_entities")
    def tradesync_entities(doc):  # type: ignore[no-untyped-def]
        text = doc.text
        found: list[tuple[int, int, str]] = []
        for pattern, label in (
            (ISIN_RE, "ISIN"),
            (MONEY_RE, "MONEY"),
            (DATE_RE, "DATE"),
            (ORG_RE, "ORG"),
        ):
            for match in pattern.finditer(text):
                found.append((match.start(), match.end(), label))
        found.sort(key=lambda item: (item[0], -(item[1] - item[0])))
        spans = []
        last_end = -1
        for start, end, label in found:
            if start < last_end:
                continue
            span = doc.char_span(start, end, label=label, alignment_mode="expand")
            if span is not None:
                spans.append(span)
                last_end = end
        doc.ents = spans
        return doc

    _nlp_cache: dict[str, object] = {}

    def _get_nlp():
        if "nlp" not in _nlp_cache:
            nlp = spacy.blank("en")
            nlp.add_pipe("tradesync_entities", last=True)
            _nlp_cache["nlp"] = nlp
        return _nlp_cache["nlp"]


def analyze_text(text: str) -> NlpHints:
    settings = get_settings()
    hints = NlpHints()
    if not settings.extraction_nlp_enabled or not text.strip():
        return hints
    if spacy is None or not _nlp_cache_available():
        hints.warnings.append("spaCy NLP unavailable; skipped NLP entity hints")
        return hints
    try:
        nlp = _get_nlp()
        doc = nlp(text[:200_000])  # type: ignore[operator]
    except Exception as exc:  # pragma: no cover - defensive
        hints.warnings.append(f"spaCy NLP failed: {exc}")
        return hints

    isins: list[str] = []
    orgs: list[str] = []
    moneys: list[str] = []
    dates: list[str] = []
    for ent in doc.ents:
        if ent.label_ == "ISIN":
            isins.append(ent.text.upper())
        elif ent.label_ == "ORG":
            orgs.append(ent.text)
        elif ent.label_ == "MONEY":
            moneys.append(ent.text)
        elif ent.label_ == "DATE":
            dates.append(ent.text)
    hints.isins = _unique(isins)
    hints.organizations = _unique(orgs)
    hints.moneys = _unique(moneys)
    hints.dates = _unique(dates)
    return hints


def _nlp_cache_available() -> bool:
    return spacy is not None and Language is not None and Span is not None
