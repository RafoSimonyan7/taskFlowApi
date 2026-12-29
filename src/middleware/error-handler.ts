import type { NextFunction, Response, Request } from "express";
import { AppError, NotFoundError } from "../lib/errors.js";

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
  return err;
}

export const notFound = (req: Request, res: Response, next: NextFunction) => {
  next(
    new NotFoundError(
      `the method ${req.method} with a request ${req.url} not found`,
    ),
  );
};
export const errorHandler = (
  rawErr: Error,
  req: any,
  res: Response,
  next: NextFunction,
) => {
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
