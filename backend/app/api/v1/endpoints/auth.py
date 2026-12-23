from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.core.errors import ConflictError, NotFoundError, PermissionDeniedError
from app.core.security import create_access_token, hash_password, verify_password
from app.db.models import User
from app.db.session import get_db
from app.models.enums import SELF_REGISTRATION_ROLES, UserApprovalStatus, UserRole
from app.schemas.auth import (
    LoginRequest,
    RegisterRequest,
    RejectUserRequest,
    TokenResponse,
    UserRead,
)
from app.services.audit import record_audit

router = APIRouter(prefix="/auth")
require_admin = require_roles(UserRole.ADMIN)


@router.post("/register", response_model=UserRead, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> User:
    if payload.role not in SELF_REGISTRATION_ROLES:
        raise PermissionDeniedError(
            "Self-registration is limited to analyst and viewer roles"
        )
    email = str(payload.email).lower()
    existing = db.scalar(select(User).where(func.lower(User.email) == email))
    if existing is not None:
        raise ConflictError("A user with this email already exists")
    user = User(
        email=email,
        hashed_password=hash_password(payload.password),
        full_name=" ".join(payload.full_name.split()),
        role=payload.role.value,
        is_active=False,
        approval_status=UserApprovalStatus.PENDING.value,
    )
    db.add(user)
    db.flush()
    record_audit(
        db,
        event_type="User registration requested",
        entity_type="user",
        entity_id=user.id,
        description=(
            f"User {user.email} requested registration with role {user.role}."
        ),
        actor=user,
        new_status=UserApprovalStatus.PENDING.value,
        metadata={
            "email": user.email,
            "role": user.role,
            "approval_status": user.approval_status,
        },
    )
    db.commit()
    return user


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    email = str(payload.email).lower()
    user = db.scalar(select(User).where(func.lower(User.email) == email))
    if user is None or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if user.approval_status == UserApprovalStatus.PENDING.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is pending administrator approval",
        )
    if user.approval_status == UserApprovalStatus.REJECTED.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account registration was rejected",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is inactive",
        )
    token = create_access_token(str(user.id), {"role": user.role})
    return TokenResponse(
        access_token=token,
        token_type="bearer",
        user=UserRead.model_validate(user),
    )


@router.get("/me", response_model=UserRead)
def me(current_user: User = Depends(get_current_user)) -> User:
    return current_user


@router.get("/users", response_model=list[UserRead])
def list_users(
    role: str | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> list[User]:
    query = (
        select(User)
        .where(
            User.is_active.is_(True),
            User.approval_status == UserApprovalStatus.APPROVED.value,
        )
        .order_by(User.full_name, User.email)
    )
    if role:
        query = query.where(User.role == role)
    return list(db.scalars(query).all())


@router.get("/admin/users", response_model=list[UserRead])
def list_users_for_admin(
    role: str | None = None,
    approval_status: str | None = None,
    q: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
) -> list[User]:
    query = select(User).order_by(User.created_at.desc(), User.email)
    if role:
        query = query.where(User.role == role)
    if approval_status:
        query = query.where(User.approval_status == approval_status)
    if q:
        pattern = f"%{q.strip()}%"
        query = query.where(User.email.ilike(pattern) | User.full_name.ilike(pattern))
    return list(db.scalars(query).all())


@router.post("/admin/users/{user_id}/approve", response_model=UserRead)
def approve_user(
    user_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise NotFoundError(f"User {user_id} not found")
    if user.approval_status == UserApprovalStatus.APPROVED.value and user.is_active:
        raise ConflictError("User is already approved")
    previous_status = user.approval_status
    user.approval_status = UserApprovalStatus.APPROVED.value
    user.is_active = True
    user.approved_by_id = current_user.id
    user.approved_at = datetime.now(UTC)
    user.rejection_reason = None
    db.flush()
    record_audit(
        db,
        event_type="User approved",
        entity_type="user",
        entity_id=user.id,
        description=(
            f"User {user.email} approved by {current_user.full_name} "
            f"({current_user.role})."
        ),
        actor=current_user,
        previous_status=previous_status,
        new_status=user.approval_status,
        metadata={
            "email": user.email,
            "role": user.role,
            "approved_by_id": str(current_user.id),
        },
    )
    db.commit()
    return user


@router.post("/admin/users/{user_id}/reject", response_model=UserRead)
def reject_user(
    user_id: UUID,
    payload: RejectUserRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise NotFoundError(f"User {user_id} not found")
    if user.id == current_user.id:
        raise ConflictError("Administrators cannot reject their own account")
    previous_status = user.approval_status
    reason = payload.reason.strip() if payload and payload.reason else None
    user.approval_status = UserApprovalStatus.REJECTED.value
    user.is_active = False
    user.approved_by_id = current_user.id
    user.approved_at = datetime.now(UTC)
    user.rejection_reason = reason
    db.flush()
    record_audit(
        db,
        event_type="User rejected",
        entity_type="user",
        entity_id=user.id,
        description=(
            f"User {user.email} rejected by {current_user.full_name} "
            f"({current_user.role})."
        ),
        actor=current_user,
        previous_status=previous_status,
        new_status=user.approval_status,
        metadata={
            "email": user.email,
            "role": user.role,
            "rejection_reason": reason,
        },
    )
    db.commit()
    return user
