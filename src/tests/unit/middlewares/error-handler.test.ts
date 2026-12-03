import type { NextFunction, Request, Response } from "express"
import { describe, expect, it, vi } from "vitest"

import { error_handler } from "../../../middlewares/error-handler-middleware.js"

const handle_error = (error: unknown) => {
  const response = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
  }

  error_handler(
    error,
    {} as Request,
    response as unknown as Response,
    vi.fn() as NextFunction
  )

  return response
}

describe("error_handler", () => {
  it("preserves valid HTTP statuses and returns an explicit response shape", () => {
    const error = Object.assign(new Error("Unauthorized"), {
      statusCode: 401,
      internal_detail: "must not be exposed",
    })
    const response = handle_error(error)

    expect(response.status).toHaveBeenCalledWith(401)
    expect(response.json).toHaveBeenCalledWith({
      statusCode: 401,
      data: null,
      success: false,
      message: "Unauthorized",
      errors: [],
    })
  })

  it.each([
    ["23505", 409],
    ["22P02", 400],
    ["23503", 400],
  ])("maps PostgreSQL code %s to HTTP %i", (code, status_code) => {
    const response = handle_error({ code, message: "Database error" })

    expect(response.status).toHaveBeenCalledWith(status_code)
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: status_code })
    )
  })

  it("defaults invalid statuses and unknown database errors to 500", () => {
    const response = handle_error({
      statusCode: 600,
      code: "unknown",
      message: "Unexpected error",
    })

    expect(response.status).toHaveBeenCalledWith(500)
  })
})
