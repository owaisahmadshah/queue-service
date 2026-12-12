import { Redis } from "ioredis"
import { describe, expect, it, vi, afterEach } from "vitest"

const { worker_processors } = vi.hoisted(() => ({
  worker_processors: [] as Array<(job: any) => Promise<unknown>>,
}))

vi.mock("bullmq", () => ({
  Job: class {},
  UnrecoverableError: class extends Error {},
  Worker: class {
    constructor(_name: string, processor: (job: any) => Promise<unknown>) {
      worker_processors.push(processor)
    }
  },
}))

import { EmailWorker } from "../../../workers/email-worker.js"
import { WebhookWorker } from "../../../workers/webhook-worker.js"
import { PermanentWebhookError } from "../../../utils/permanent-webhook-error.js"

const build = (channel: "email" | "webhook", send_error: Error) => {
  const notification_job_service = {
    get_by_id: vi.fn().mockResolvedValue({ id: "job-id", status: "pending" }),
    update_status: vi.fn().mockResolvedValue({}),
    increment_attempts: vi.fn().mockResolvedValue({}),
  }
  const dead_letter_logs_service = {
    move_to_dead_letter_log: vi.fn().mockResolvedValue({}),
  }
  const args: any[] = [
    notification_job_service,
    { create_log: vi.fn() },
    {
      send_email: vi.fn().mockRejectedValue(send_error),
      send_webhook: vi.fn().mockRejectedValue(send_error),
    },
    {} as Redis,
    dead_letter_logs_service,
  ]
  if (channel === "email") new (EmailWorker as any)(...args)
  else new (WebhookWorker as any)(...args)
  return { notification_job_service, dead_letter_logs_service }
}

const run = (attemptsMade: number, attempts: number) =>
  worker_processors[0]!({
    data: { id: "job-id", payload: {} },
    attemptsMade,
    opts: { attempts },
  })

describe("dead-lettering on final failure", () => {
  afterEach(() => {
    worker_processors.length = 0
  })

  it.each(["email", "webhook"] as const)(
    "dead-letters a %s job on its final attempt",
    async (channel) => {
      const m = build(channel, new Error("boom"))

      await expect(run(2, 3)).rejects.toThrow("boom")

      expect(
        m.dead_letter_logs_service.move_to_dead_letter_log
      ).toHaveBeenCalledWith("job-id", "boom")
      expect(m.notification_job_service.update_status).toHaveBeenCalledWith(
        "job-id",
        "dead"
      )
    }
  )

  it.each(["email", "webhook"] as const)(
    "does not dead-letter a %s job before its final attempt",
    async (channel) => {
      const m = build(channel, new Error("boom"))

      await expect(run(0, 3)).rejects.toThrow("boom")

      expect(
        m.dead_letter_logs_service.move_to_dead_letter_log
      ).not.toHaveBeenCalled()
    }
  )

  it("dead-letters a permanent webhook failure on the first attempt", async () => {
    const m = build("webhook", new PermanentWebhookError("410 Gone"))

    await expect(run(0, 3)).rejects.toThrow("410 Gone")

    expect(
      m.dead_letter_logs_service.move_to_dead_letter_log
    ).toHaveBeenCalledWith("job-id", "410 Gone")
  })
})
