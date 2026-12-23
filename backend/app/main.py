from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import func, select

from app.api.v1.router import api_router
from app.core.config import Settings, get_settings
from app.core.errors import TradeSyncError
from app.core.security import hash_password
from app.db.base import Base
from app.db.models import User
from app.db.session import get_engine, get_sessionmaker
from app.services.audit import record_audit


def _bootstrap_admin(settings: Settings) -> None:
    if not settings.bootstrap_admin_email or not settings.bootstrap_admin_password:
        return
    email = settings.bootstrap_admin_email.lower()
    session = get_sessionmaker()()
    try:
        existing = session.scalar(select(User).where(func.lower(User.email) == email))
        if existing is not None:
            return
        user = User(
            email=email,
            hashed_password=hash_password(settings.bootstrap_admin_password),
            full_name=settings.bootstrap_admin_name,
            role="admin",
            is_active=True,
            approval_status="approved",
        )
        session.add(user)
        session.flush()
        record_audit(
            session,
            event_type="User registered",
            entity_type="user",
            entity_id=user.id,
            description=f"Bootstrap admin {user.email} created from environment.",
            actor=user,
            metadata={"email": user.email, "role": user.role, "bootstrap": True},
        )
        session.commit()
    finally:
        session.close()


@asynccontextmanager
async def lifespan(application: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    if settings.auto_create_tables:
        # Importing models registers every table on Base.metadata.
        import app.db.models  # noqa: F401

        Base.metadata.create_all(bind=get_engine())
    _bootstrap_admin(settings)
    yield


def create_app() -> FastAPI:
    """Create and configure the TradeSync AI application."""

    settings = get_settings()

    application = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description=(
            "Intelligent Trade Reconciliation and Exception Management Platform."
        ),
        debug=settings.debug,
        lifespan=lifespan,
    )

    if settings.cors_origins:
        application.add_middleware(
            CORSMiddleware,
            allow_origins=settings.cors_origins,
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )

    @application.exception_handler(TradeSyncError)
    async def tradesync_error_handler(
        request: Request, exc: TradeSyncError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.message, "error": exc.__class__.__name__},
        )

    application.include_router(
        api_router,
        prefix=settings.api_v1_prefix,
    )

    return application


app = create_app()
