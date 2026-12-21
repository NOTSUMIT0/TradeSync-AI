class TradeSyncError(Exception):
    """Base class for explicit domain errors."""

    status_code = 400

    def __init__(self, message: str, *, status_code: int | None = None) -> None:
        super().__init__(message)
        self.message = message
        if status_code is not None:
            self.status_code = status_code


class NotFoundError(TradeSyncError):
    status_code = 404


class ConflictError(TradeSyncError):
    status_code = 409


class ValidationError(TradeSyncError):
    status_code = 422


class ExtractionError(TradeSyncError):
    status_code = 422


class PermissionDeniedError(TradeSyncError):
    status_code = 403


class UnsupportedDocumentError(TradeSyncError):
    status_code = 415


class PayloadTooLargeError(TradeSyncError):
    status_code = 413
