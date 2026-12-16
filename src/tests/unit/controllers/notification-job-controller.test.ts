import type { Request, Response, NextFunction } from "express"
import { describe, expect, it, vi } from "vitest"

import { NotificationJobController } from "../../../controllers/notification-job-controller.js"
import type { NotificationJobService } from "../../../services/notification-job-service.js"
import { ApiError } from "../../../utils/api-error.js"

describe("NotificationJobController", () => {
  it("passes a 404 error to middleware when the job does not exist", async () => {
    const notification_job_service = {
      get_by_id_for_user: vi.fn().mockResolvedValue(null),
    }
    const controller = new NotificationJobController(
      notification_job_service as unknown as NotificationJobService
    )
    const response = { status: vi.fn(), json: vi.fn() } as unknown as Response
    const next = vi.fn() as NextFunction

    controller.get_job_by_id(
      {
        params: { id: "missing-id" },
        user: { id: "user-uuid-456" },
      } as unknown as Request,
      response,
      next
    )

    await vi.waitFor(() => {
      expect(next).toHaveBeenCalledWith(expect.any(ApiError))
    })
    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 404,
        message: "Notification job not found",
      })
    )
    expect(notification_job_service.get_by_id_for_user).toHaveBeenCalledWith(
      "missing-id",
      "user-uuid-456"
    )
    expect(response.status).not.toHaveBeenCalled()
  })
})
