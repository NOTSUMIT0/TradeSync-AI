from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.db.models import User
from app.db.session import get_db
from app.models.enums import UserRole
from app.schemas.deletions import DeletionRequestRead, DeletionReviewRequest
from app.services.deletion_service import (
    approve_deletion_request,
    get_deletion_request_or_404,
    list_deletion_requests,
    reject_deletion_request,
)

router = APIRouter(prefix="/deletion-requests")
require_admin = require_roles(UserRole.ADMIN)
require_reviewer = require_roles(UserRole.ADMIN, UserRole.OPS_MANAGER, UserRole.ANALYST)


@router.get("", response_model=list[DeletionRequestRead])
def list_deletion_requests_endpoint(
    status: str | None = Query(default=None),
    entity_type: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _: User = Depends(require_reviewer),
) -> list:
    return list_deletion_requests(db, status=status, entity_type=entity_type)


@router.post("/{request_id}/approve", response_model=DeletionRequestRead)
def approve_deletion_request_endpoint(
    request_id: UUID,
    payload: DeletionReviewRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    request = get_deletion_request_or_404(db, request_id)
    request = approve_deletion_request(db, request, current_user, payload)
    db.commit()
    return request


@router.post("/{request_id}/reject", response_model=DeletionRequestRead)
def reject_deletion_request_endpoint(
    request_id: UUID,
    payload: DeletionReviewRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    request = get_deletion_request_or_404(db, request_id)
    request = reject_deletion_request(db, request, current_user, payload)
    db.commit()
    return request
