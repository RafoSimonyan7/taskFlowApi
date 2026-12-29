export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    public message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Resource not found", code = "NOT_FOUND") {
    super(404, code, message);
  }
}

export class ValidationError extends AppError {
  constructor(
    message = "Resource has validation error",
    code = "VALIDATION_ERROR",
    details?: unknown,
  ) {
    super(400, code, message, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Resource Unauthorized", code = "UNAUTHORIZED") {
    super(401, code, message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Resource Forbidden", code = "FORBIDDEN") {
    super(403, code, message);
  }
}

export class ConflictError extends AppError {
  constructor(message = "Resource already exists", code = "CONFLICT") {
    super(409, code, message);
  }
}
