import type { ErrorRequestHandler } from "express"
import type { Request, Response, NextFunction } from "express"
import { ApiError } from "../utils/api-error.js"
import logger from "../utils/logger.js"

const error_handler: ErrorRequestHandler = (
  err: any,
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  let error = err

  if (!(error instanceof ApiError)) {
    const postgres_status_codes: Record<string, number> = {
      "23505": 409,
      "22P02": 400,
      "23503": 400,
    }
    const has_valid_status_code =
      typeof error?.statusCode === "number" &&
      error.statusCode >= 400 &&
      error.statusCode < 600
    const status_code = has_valid_status_code
      ? error.statusCode
      : (postgres_status_codes[error?.code] ?? 500)
    const message = error?.message || "Something went wrong"

    error = new ApiError(
      status_code,
      message,
      error?.errors ?? [],
      error?.stack
    )
  }

  const response = {
    statusCode: error.statusCode,
    data: null,
    success: false,
    message: error.message,
    errors: error.errors ?? [],
    ...(process.env.NODE_ENV === "development" ? { stack: error.stack } : {}),
  }

  if (error.statusCode >= 500) {
    logger.error("Unhandled server error", {
      status_code: error.statusCode,
      method: req.method,
      url: req.originalUrl,
      error,
    })
  }

  res.status(error.statusCode).json(response)
}

export { error_handler }
