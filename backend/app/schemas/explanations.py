from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class DiscrepancyExplanation(BaseModel):
    model_config = ConfigDict(extra="ignore")

    field: str = Field(min_length=1, max_length=128)
    explanation: str = Field(min_length=1, max_length=2000)


class ExplanationRead(BaseModel):
    model_config = ConfigDict(extra="ignore")

    source: Literal["gemini", "deterministic_fallback"]
    model: str | None = None
    generated_at: datetime
    headline: str = Field(min_length=1, max_length=300)
    summary: str = Field(min_length=1, max_length=4000)
    discrepancy_explanations: list[DiscrepancyExplanation] = Field(default_factory=list)
    recommended_next_steps: list[str] = Field(default_factory=list)
    confidence_note: str = Field(min_length=1, max_length=2000)
    error: str | None = Field(default=None, max_length=500)
