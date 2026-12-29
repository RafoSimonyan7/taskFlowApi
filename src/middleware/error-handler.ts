import type {
  NextFunction,
  Response,
  Request,
  ErrorRequestHandler,
} from "express";
import { AppError, NotFoundError } from "../lib/errors.js";

function isExposableClientError(err: unknown): err is { status: number; message: string } {
  if (typeof err !== "object" || err === null) {
    return false;
  }

  if (!("expose" in err) || !("status" in err)) {
    return false;
  }

  return (
    typeof err.expose === "boolean" &&
    err.expose &&
    typeof err.status === "number" &&
    err.status >= 400 &&
    err.status < 500
  );
}

function normalizeError(err: unknown): unknown {
  if (typeof err === "object" && err !== null && "type" in err) {
    if (err.type === "entity.parse.failed") {
      return new AppError(
        400,
        "INVALID_JSON",
        "Request body is not valid JSON",
      );
    }
    if (err.type === "entity.too.large") {
      return new AppError(
        413,
        "PAYLOAD_TOO_LARGE",
        "Request body is too large",
      );
    }
  }

  if (isExposableClientError(err)) {
    return new AppError(err.status, "BAD_REQUEST", "Invalid request");
  }

  return err;
}

export const notFound = (req: Request, _res: Response, next: NextFunction) => {
  next(new NotFoundError(`Route ${req.method} ${req.originalUrl} not found`));
};
export const errorHandler: ErrorRequestHandler = (rawErr, req, res, next) => {
  if (res.headersSent) {
    next(rawErr);
    return;
  }

  const err = normalizeError(rawErr);

  if (err instanceof AppError) {
    res.status(err.status).json({
      error: { code: err.code, message: err.message, details: err.details },
    });
    return;
  }

  console.error(err);
  res.status(500).json({
    error: { code: "INTERNAL_SERVER_ERROR", message: "Internal server error" },
  });
};
