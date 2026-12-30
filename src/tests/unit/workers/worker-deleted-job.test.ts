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
import logger from "../../../utils/logger.js"

const build_worker = (
  channel: "email" | "webhook",
  notification_job_service: Record<string, any>
) => {
  const delivery_logs_service = { create_log: vi.fn() }
  const send = vi.fn()

  if (channel === "email") {
    const email_provider_service = {
      find_default_by_user_id: vi.fn().mockResolvedValue({
        api_key: "re_test_key",
        provider: "resend",
        default_from_email: "noreply@example.com",
      }),
    }
    const email_adapters = new Map([
      ["resend" as const, { provider: "resend" as const, send }],
    ])

    new EmailWorker(
      notification_job_service as any,
      delivery_logs_service as any,
      {} as Redis,
      {} as any,
      email_provider_service as any,
      email_adapters
    )
  } else {
    new WebhookWorker(
      notification_job_service as any,
      delivery_logs_service as any,
      { send_webhook: send } as any,
      {} as Redis,
      {} as any
    )
  }

  return { send, delivery_logs_service }
}

describe("workers handling deleted or cancelled jobs", () => {
  afterEach(() => {
    worker_processors.length = 0
    vi.restoreAllMocks()
  })

  it.each(["email", "webhook"] as const)(
    "skips sending when a %s job is already cancelled",
    async (channel) => {
      const notification_job_service = {
        get_by_id: vi.fn().mockResolvedValue({
          id: "job-id",
          user_id: "user-id",
          status: "cancelled",
        }),
        claim_for_processing: vi.fn(),
        update_status: vi.fn(),
      }
      const { send } = build_worker(channel, notification_job_service)

      await expect(
        worker_processors[0]!({
          data: { id: "job-id", payload: {} },
          attemptsMade: 0,
        })
      ).resolves.toBeUndefined()

      expect(
        notification_job_service.claim_for_processing
      ).not.toHaveBeenCalled()
      expect(send).not.toHaveBeenCalled()
    }
  )

  it.each(["email", "webhook"] as const)(
    "does not send or retry a %s job when claim_for_processing returns null (deleted or cancelled mid-flight)",
    async (channel) => {
      const notification_job_service = {
        get_by_id: vi.fn().mockResolvedValue({
          id: "job-id",
          user_id: "user-id",
          status: "pending",
        }),
        claim_for_processing: vi.fn().mockResolvedValue(null),
        update_status: vi.fn(),
      }
      const info_spy = vi.spyOn(logger, "info").mockImplementation(() => logger)
      const { send } = build_worker(channel, notification_job_service)

      await expect(
        worker_processors[0]!({
          data: { id: "job-id", payload: {} },
          attemptsMade: 0,
        })
      ).resolves.toBeUndefined()

      expect(
        notification_job_service.claim_for_processing
      ).toHaveBeenCalledWith("job-id")
      expect(send).not.toHaveBeenCalled()
      expect(notification_job_service.update_status).not.toHaveBeenCalled()
      expect(info_spy).toHaveBeenCalledWith(
        "Job is cancelled, completed, dead, deleted, or already processing; skipping"
      )
    }
  )
})
