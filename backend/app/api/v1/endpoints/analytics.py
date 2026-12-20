from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.models import User
from app.db.session import get_db
from app.schemas.analytics import (
    ExceptionAnalytics,
    MatchingAnalytics,
    OverviewAnalytics,
)
from app.services.analytics_service import (
    exception_analytics,
    matching_analytics,
    overview_analytics,
)

router = APIRouter(prefix="/analytics")


@router.get("/overview", response_model=OverviewAnalytics)
def get_overview_analytics(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> OverviewAnalytics:
    return overview_analytics(db)


@router.get("/matching", response_model=MatchingAnalytics)
def get_matching_analytics(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> MatchingAnalytics:
    return matching_analytics(db)


@router.get("/exceptions", response_model=ExceptionAnalytics)
def get_exception_analytics(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> ExceptionAnalytics:
    return exception_analytics(db)
