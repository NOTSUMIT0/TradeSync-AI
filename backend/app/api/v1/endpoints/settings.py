from typing import Any

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.api.deps import get_current_user
from app.core.config import get_settings as get_app_settings
from app.db.models import User

router = APIRouter(prefix="/settings")


class PublicSettingsRead(BaseModel):
    matching_tolerances: dict[str, Any]
    risk_thresholds: dict[str, Any]
    require_dual_approval: bool
    max_upload_size_mb: int
    fx_rates: dict[str, str]
    matching_engine_version: str


@router.get("", response_model=PublicSettingsRead)
def get_public_settings(
    _: User = Depends(get_current_user),
) -> PublicSettingsRead:
    settings = get_app_settings()
    return PublicSettingsRead(
        matching_tolerances={
            "price_pct": str(settings.matching_price_tolerance_pct),
            "quantity_units": str(settings.matching_quantity_tolerance_units),
            "settlement_days": settings.matching_settlement_tolerance_days,
            "trade_date_days": settings.matching_trade_date_tolerance_days,
        },
        risk_thresholds={
            "high": settings.risk_high_threshold,
            "critical": settings.risk_critical_threshold,
        },
        require_dual_approval=settings.require_dual_approval,
        max_upload_size_mb=settings.max_upload_size_mb,
        fx_rates={key: str(value) for key, value in settings.fx_rates.items()},
        matching_engine_version=settings.matching_engine_version,
    )
