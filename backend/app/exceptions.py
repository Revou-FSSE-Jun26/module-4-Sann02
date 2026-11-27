"""Typed exceptions raised by services; one global handler maps them to JSON."""


class AppException(Exception):
    status_code = 500
    message = "Internal server error"

    def __init__(self, message: str | None = None):
        super().__init__(message or self.message)
        if message:
            self.message = message


class ValidationFailed(AppException):
    status_code = 400
    message = "Validation failed"


class InvalidCredentialsError(AppException):
    status_code = 401
    message = "Invalid email or password"


class UnauthorizedBoardAccessError(AppException):
    status_code = 403
    message = "You do not have access to this board"


class NotOwnerError(AppException):
    status_code = 403
    message = "Only the owner can change this resource"


class ConflictError(AppException):
    status_code = 409
    message = "Resource already exists"


class BoardNotFoundException(AppException):
    status_code = 404
    message = "Board not found"


class ColumnNotFoundException(AppException):
    status_code = 404
    message = "Column not found"


class CardNotFoundException(AppException):
    status_code = 404
    message = "Card not found"


class CommentNotFoundException(AppException):
    status_code = 404
    message = "Comment not found"


class NotificationNotFoundException(AppException):
    status_code = 404
    message = "Notification not found"


class UserNotFoundException(AppException):
    status_code = 404
    message = "User not found"
