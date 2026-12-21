from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.errors import ConflictError, PermissionDeniedError
from app.core.security import create_access_token, hash_password, verify_password
from app.db.models import User
from app.db.session import get_db
from app.models.enums import SELF_REGISTRATION_ROLES
from app.schemas.auth import LoginRequest, RegisterRequest, TokenResponse, UserRead
from app.services.audit import record_audit

router = APIRouter(prefix="/auth")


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
        is_active=True,
    )
    db.add(user)
    db.flush()
    record_audit(
        db,
        event_type="User registered",
        entity_type="user",
        entity_id=user.id,
        description=f"User {user.email} registered with role {user.role}.",
        actor=user,
        metadata={"email": user.email, "role": user.role},
    )
    db.commit()
    return user


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    email = str(payload.email).lower()
    user = db.scalar(select(User).where(func.lower(User.email) == email))
    if (
        user is None
        or not user.is_active
        or not verify_password(payload.password, user.hashed_password)
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
            headers={"WWW-Authenticate": "Bearer"},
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
    query = select(User).order_by(User.full_name, User.email)
    if role:
        query = query.where(User.role == role)
    return list(db.scalars(query).all())
