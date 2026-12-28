import { Redis } from "ioredis"
import { describe, expect, it, vi, afterEach } from "vitest"

const { worker_processors } = vi.hoisted(() => ({
  worker_processors: [] as Array<
    (job: {
      data: Record<string, any>
      attemptsMade: number
    }) => Promise<unknown>
  >,
}))

vi.mock("bullmq", () => ({
  Job: class {},
  UnrecoverableError: class extends Error {},
  Worker: class {
    constructor(
      _queue_name: string,
      processor: (job: {
        data: Record<string, any>
        attemptsMade: number
      }) => Promise<unknown>
    ) {
      worker_processors.push(processor)
    }
  },
}))

import { EmailWorker } from "../../../workers/email-worker.js"
import { WebhookWorker } from "../../../workers/webhook-worker.js"
import { ApiError } from "../../../utils/api-error.js"
import logger from "../../../utils/logger.js"

describe("workers handling deleted jobs", () => {
  afterEach(() => {
    worker_processors.length = 0
    vi.restoreAllMocks()
  })

  it.each([
    ["email", "update_status"],
    ["email", "increment_attempts"],
    ["webhook", "update_status"],
    ["webhook", "increment_attempts"],
  ])(
    "does not retry a %s job deleted during %s",
    async (channel, deletion_point) => {
      const notification_job_service = {
        get_by_id: vi.fn().mockResolvedValue({
          id: "job-id",
          status: "pending",
        }),
        update_status: vi.fn(),
        increment_attempts: vi.fn(),
      }
      if (deletion_point === "update_status") {
        notification_job_service.update_status.mockRejectedValue(
          new ApiError(404, "Missing")
        )
      } else {
        notification_job_service.update_status.mockResolvedValue({})
        notification_job_service.increment_attempts.mockRejectedValue(
          new ApiError(404, "Missing")
        )
      }
      const delivery_logs_service = { create_log: vi.fn() }
      const channel_service =
        channel === "email"
          ? { send_email: vi.fn() }
          : { send_webhook: vi.fn() }
      const warn_spy = vi.spyOn(logger, "warn").mockImplementation(() => logger)

      if (channel === "email") {
        new EmailWorker(
          notification_job_service as any,
          delivery_logs_service as any,
          {} as Redis,
          {} as any,
          {} as any,
          new Map()
        )
      } else {
        new WebhookWorker(
          notification_job_service as any,
          delivery_logs_service as any,
          channel_service as any,
          {} as Redis,
          {} as any
        )
      }

      await expect(
        worker_processors[0]!({
          data: { id: "job-id", payload: {} },
          attemptsMade: 0,
        })
      ).resolves.toBeUndefined()
      if (deletion_point === "update_status") {
        expect(
          notification_job_service.increment_attempts
        ).not.toHaveBeenCalled()
      } else {
        expect(
          notification_job_service.increment_attempts
        ).toHaveBeenCalledOnce()
      }
      expect(
        channel_service.send_email ?? channel_service.send_webhook
      ).not.toHaveBeenCalled()
      expect(warn_spy).toHaveBeenCalledWith(
        "Notification job no longer exists; skipping",
        { job_id: "job-id" }
      )
    }
  )
})
