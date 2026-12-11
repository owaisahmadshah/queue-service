import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"

import { OutboxRelay } from "../../../workers/outbox-relay.js"
import {
  OutboxRepository,
  type ClaimedOutboxJob,
} from "../../../repositories/outbox-jobs-repository.js"
import type { NotificationQueue } from "../../../queues/notification-queue.js"
import { make_outbox_repository } from "../../__mocks__/repositories.js"
import { make_notification_queue } from "../../__mocks__/services.js"
import { mock_tx, with_transaction } from "../../__mocks__/pool.js"
import logger from "../../../utils/logger.js"

const make_claimed_job = (
  overrides: Partial<ClaimedOutboxJob> = {}
): ClaimedOutboxJob => ({
  outbox_id: "outbox-uuid-123",
  id: "job-uuid-123",
  channel: "email",
  payload: { to: "test@example.com", subject: "Hello", html: "<p>Hi</p>" },
  priority: 1,
  max_attempts: 3,
  scheduled_at: null,
  ...overrides,
})

const make_mocks = () => ({
  outbox_repository: make_outbox_repository(),
  notification_queue: make_notification_queue(),
})

const make_relay = (mocks: ReturnType<typeof make_mocks>) => {
  return new OutboxRelay(
    mocks.outbox_repository as OutboxRepository,
    mocks.notification_queue as NotificationQueue
  )
}

describe("OutboxRelay", () => {
  let mocks: ReturnType<typeof make_mocks>
  let relay: OutboxRelay

  beforeEach(() => {
    vi.useFakeTimers()
    mocks = make_mocks()
    relay = make_relay(mocks)
    vi.mocked(with_transaction).mockClear()
  })

  afterEach(async () => {
    await relay.stop()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  describe("poll", () => {
    it("should return 0 and skip queue dispatch when no pending outbox jobs exist", async () => {
      vi.mocked(mocks.outbox_repository.claim_pending!).mockResolvedValue([])

      const count = await relay.poll()

      expect(count).toBe(0)
      expect(with_transaction).toHaveBeenCalledOnce()
      expect(mocks.outbox_repository.claim_pending).toHaveBeenCalledWith(
        50,
        mock_tx
      )
      expect(mocks.notification_queue.add_email_job).not.toHaveBeenCalled()
      expect(mocks.notification_queue.add_webhook_job).not.toHaveBeenCalled()
      expect(mocks.outbox_repository.mark_processed).not.toHaveBeenCalled()
    })

    it("should claim pending jobs, dispatch email and webhook channels, and mark outbox rows processed", async () => {
      const email_job = make_claimed_job({
        outbox_id: "outbox-1",
        id: "job-1",
        channel: "email",
        priority: 5,
        max_attempts: 4,
      })
      const webhook_job = make_claimed_job({
        outbox_id: "outbox-2",
        id: "job-2",
        channel: "webhook",
        payload: {
          url: "https://example.com/hook",
          method: "POST",
          data: {
            event: "notification.sent",
            job_id: "job-2",
            timestamp: "2026-01-01T00:00:00Z",
            body: {},
          },
        },
        priority: 2,
        max_attempts: 3,
      })

      vi.mocked(mocks.outbox_repository.claim_pending!).mockResolvedValue([
        email_job,
        webhook_job,
      ])
      vi.mocked(mocks.notification_queue.add_email_job!).mockResolvedValue(
        {} as any
      )
      vi.mocked(mocks.notification_queue.add_webhook_job!).mockResolvedValue(
        {} as any
      )
      vi.mocked(mocks.outbox_repository.mark_processed!).mockResolvedValue()

      const count = await relay.poll()

      expect(count).toBe(2)

      expect(mocks.notification_queue.add_email_job).toHaveBeenCalledWith(
        {
          id: "job-1",
          channel: "email",
          payload: email_job.payload,
          priority: 5,
        },
        expect.objectContaining({
          jobId: "job-1",
          attempts: 4,
          priority: 5,
          backoff: { type: "exponential", delay: 60000 },
        })
      )

      expect(mocks.notification_queue.add_webhook_job).toHaveBeenCalledWith(
        {
          id: "job-2",
          channel: "webhook",
          payload: webhook_job.payload,
          priority: 2,
        },
        expect.objectContaining({
          jobId: "job-2",
          attempts: 3,
          priority: 2,
          backoff: { type: "exponential", delay: 60000 },
        })
      )

      expect(mocks.outbox_repository.mark_processed).toHaveBeenCalledWith(
        ["outbox-1", "outbox-2"],
        mock_tx
      )
    })

    it("should compute delay from scheduled_at when job is scheduled in the future", async () => {
      const now = new Date("2026-01-01T10:00:00.000Z")
      vi.setSystemTime(now)

      const scheduled_job = make_claimed_job({
        scheduled_at: new Date("2026-01-01T10:05:00.000Z"),
      })

      vi.mocked(mocks.outbox_repository.claim_pending!).mockResolvedValue([
        scheduled_job,
      ])
      vi.mocked(mocks.notification_queue.add_email_job!).mockResolvedValue(
        {} as any
      )
      vi.mocked(mocks.outbox_repository.mark_processed!).mockResolvedValue()

      await relay.poll()

      expect(mocks.notification_queue.add_email_job).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          delay: 5 * 60 * 1000,
        })
      )
    })

    it("should not mark outbox rows processed and should log error when queue dispatch fails", async () => {
      const job = make_claimed_job()
      const error_spy = vi
        .spyOn(logger, "error")
        .mockImplementation(() => logger)

      vi.mocked(mocks.outbox_repository.claim_pending!).mockResolvedValue([job])
      vi.mocked(mocks.notification_queue.add_email_job!).mockRejectedValue(
        new Error("Redis unavailable")
      )

      const count = await relay.poll()

      expect(count).toBe(0)
      expect(mocks.outbox_repository.mark_processed).not.toHaveBeenCalled()
      expect(error_spy).toHaveBeenCalledWith(
        "OutboxRelay poll failed:",
        expect.any(Error)
      )
    })
  })

  describe("cleanup", () => {
    it("should delete processed rows older than retention window", async () => {
      vi.mocked(
        mocks.outbox_repository.delete_processed_older_than!
      ).mockResolvedValue(12)

      await relay.cleanup()

      expect(
        mocks.outbox_repository.delete_processed_older_than
      ).toHaveBeenCalledWith(24)
    })
  })
})
