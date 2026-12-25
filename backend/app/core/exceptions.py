class AppError(Exception):
    """Base class for domain errors mapped cleanly to HTTP responses."""

    status_code: int = 400

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


class NotFoundError(AppError):
    status_code = 404


class ConflictError(AppError):
    status_code = 409


class UpstreamAIError(AppError):
    status_code = 502


class ServiceUnavailableError(AppError):
    status_code = 503
