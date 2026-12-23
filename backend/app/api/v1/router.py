from fastapi import APIRouter

from app.api.v1.endpoints import (
    analytics,
    audit,
    auth,
    confirmations,
    deletions,
    documents,
    exceptions,
    health,
    settings,
    trades,
)

api_router = APIRouter()

api_router.include_router(
    health.router,
    tags=["Health"],
)
api_router.include_router(auth.router, tags=["Authentication"])
api_router.include_router(settings.router, tags=["Settings"])
api_router.include_router(trades.router, tags=["Trades"])
api_router.include_router(documents.router, tags=["Documents"])
api_router.include_router(exceptions.router, tags=["Exceptions"])
api_router.include_router(analytics.router, tags=["Analytics"])
api_router.include_router(audit.router, tags=["Audit"])
api_router.include_router(confirmations.router, tags=["Confirmations"])
api_router.include_router(deletions.router, tags=["Deletion Requests"])
