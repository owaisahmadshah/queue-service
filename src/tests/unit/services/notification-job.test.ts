import { describe, it, expect, vi, beforeEach } from "vitest"

import type { NotificationJobRepository } from "../../../repositories/notification-job-repository.js"
import type { CryptoService } from "../../../services/crypto-service.js"
import type { NotificationQueue } from "../../../queues/notification-queue.js"
import type { DeliveryLogsService } from "../../../services/delivery-logs-service.js"
import type { DeadLetterLogsRepository } from "../../../repositories/dead-letter-logs-repository.js"
import type { OutboxRepository } from "../../../repositories/outbox-jobs-repository.js"
import type { EmailProviderService } from "../../../services/email-provider-service.js"

import { NotificationJobService } from "../../../services/notification-job-service.js"
import {
  make_notification_job_repository,
  make_outbox_repository,
  make_dead_letter_logs_repository,
} from "../../__mocks__/repositories.js"
import { pool, mock_tx } from "../../__mocks__/pool.js"
import { ApiError } from "../../../utils/api-error.js"

import {
  make_crypto_service,
  make_delivery_logs_service,
  make_notification_queue,
  make_email_provider_service,
} from "../../__mocks__/services.js"

import type {
  PaginatedNotificationJobs,
  Stats,
} from "../../../types/notification-job-type.js"

const make_job: any = (
  overrides: Partial<ReturnType<typeof make_job>> = {}
): any => ({
  id: "job-uuid-123",
  user_id: "user-uuid-456",
  channel: "email",
  status: "pending",
  payload: { to: "test@example.com", subject: "Hello", html: "<p>Hi</p>" },
  priority: 0,
  idempotency_key: "key-abc",
  request_hash: "hash-xyz",
  max_attempts: 3,
  attempts: 0,
  scheduled_at: null,
  created_at: new Date("2025-01-01T00:00:00Z"),
  updated_at: new Date("2025-01-01T00:00:00Z"),
  last_attempted_at: null,
  ...overrides,
})

const make_create_input = (overrides: Record<string, any> = {}): any => ({
  user_id: "user-uuid-456",
  channel: "email",
  payload: { to: "test@example.com", subject: "Hello", html: "<p>Hi</p>" },
  priority: 0,
  idempotency_key: "key-abc",
  max_attempts: 3,
  scheduled_at: null,
  ...overrides,
})

const make_pg_error = (code: string, constraint?: string) =>
  Object.assign(new Error("duplicate key value violates unique constraint"), {
    code,
    constraint,
  })

const make_mocks = () => ({
  notification_job_repository: make_notification_job_repository(),
  crypto_service: make_crypto_service(),
  notification_queue: make_notification_queue(),
  delivery_logs_service: make_delivery_logs_service(),
  dead_letter_logs_repository: make_dead_letter_logs_repository(),
  outbox_repository: make_outbox_repository(),
  email_provider_service: make_email_provider_service(),
})

const make_service = (mocks: ReturnType<typeof make_mocks>) => {
  return new NotificationJobService(
    mocks.notification_job_repository as NotificationJobRepository,
    mocks.crypto_service as CryptoService,
    mocks.notification_queue as NotificationQueue,
    mocks.delivery_logs_service as DeliveryLogsService,
    mocks.dead_letter_logs_repository as DeadLetterLogsRepository,
    mocks.outbox_repository as OutboxRepository,
    mocks.email_provider_service as EmailProviderService
  )
}

describe("NotificationJobService", () => {
  let mocks: ReturnType<typeof make_mocks>
  let service: NotificationJobService

  beforeEach(() => {
    mocks = make_mocks()
    service = make_service(mocks)
    vi.mocked(
      mocks.email_provider_service.find_default_by_user_id!
    ).mockResolvedValue({
      api_key: "re_test_key",
      provider: "resend",
      default_from_email: "noreply@example.com",
    })
  })

  describe("create", () => {
    it("should create a new job and write outbox row when no duplicate exists", async () => {
      const input = make_create_input()
      const created_job = make_job()

      vi.mocked(
        mocks.crypto_service.gen_idempotency_key_fingerprint!
      ).mockReturnValue("hash-xyz")
      vi.mocked(mocks.notification_job_repository.create!).mockResolvedValue(
        created_job
      )
      vi.mocked(mocks.outbox_repository.create!).mockResolvedValue()

      const result = await service.create(input)

      expect(result).toEqual(created_job)
      expect(
        mocks.notification_job_repository.find_by_idempotency
      ).not.toHaveBeenCalled()
      expect(mocks.notification_job_repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          user_id: input.user_id,
          channel: input.channel,
          payload: input.payload,
          status: "pending",
          request_hash: "hash-xyz",
        }),
        mock_tx
      )
      expect(mocks.outbox_repository.create).toHaveBeenCalledWith(
        created_job.id,
        mock_tx
      )
    })

    it("should throw 400 when creating an email job without a default provider", async () => {
      const input = make_create_input({ channel: "email" })

      vi.mocked(
        mocks.crypto_service.gen_idempotency_key_fingerprint!
      ).mockReturnValue("hash-xyz")
      vi.mocked(
        mocks.email_provider_service.find_default_by_user_id!
      ).mockResolvedValue(null)

      await expect(service.create(input)).rejects.toMatchObject({
        statusCode: 400,
        message: "No default email provider configured for this account",
      })

      expect(mocks.notification_job_repository.create).not.toHaveBeenCalled()
      expect(mocks.outbox_repository.create).not.toHaveBeenCalled()
    })

    it("should allow webhook jobs without a default email provider", async () => {
      const input = make_create_input({
        channel: "webhook",
        payload: { url: "https://example.com/hook", method: "POST", data: {} },
      })
      const created_job = make_job({ channel: "webhook" })

      vi.mocked(
        mocks.crypto_service.gen_idempotency_key_fingerprint!
      ).mockReturnValue("hash-xyz")
      vi.mocked(
        mocks.email_provider_service.find_default_by_user_id!
      ).mockResolvedValue(null)
      vi.mocked(mocks.notification_job_repository.create!).mockResolvedValue(
        created_job
      )
      vi.mocked(mocks.outbox_repository.create!).mockResolvedValue()

      const result = await service.create(input)

      expect(result).toEqual(created_job)
      expect(
        mocks.email_provider_service.find_default_by_user_id
      ).not.toHaveBeenCalled()
    })

    it("should return existing job on idempotency constraint violation when payload hash matches", async () => {
      const input = make_create_input()
      const existing_job = make_job({ request_hash: "hash-xyz" })

      vi.mocked(
        mocks.crypto_service.gen_idempotency_key_fingerprint!
      ).mockReturnValue("hash-xyz")
      vi.mocked(mocks.notification_job_repository.create!).mockRejectedValue(
        make_pg_error("23505", "idx_user_idempotency_active")
      )
      vi.mocked(
        mocks.notification_job_repository.find_by_idempotency!
      ).mockResolvedValue(existing_job)

      const result = await service.create(input)

      expect(result).toEqual(existing_job)
      expect(
        mocks.notification_job_repository.find_by_idempotency
      ).toHaveBeenCalledWith(input.user_id, input.idempotency_key)
      expect(mocks.outbox_repository.create).not.toHaveBeenCalled()
    })

    it("should throw 409 on idempotency constraint violation when payload hash differs", async () => {
      const input = make_create_input()
      const existing_job = make_job({ request_hash: "different-hash" })

      vi.mocked(
        mocks.crypto_service.gen_idempotency_key_fingerprint!
      ).mockReturnValue("hash-xyz")
      vi.mocked(mocks.notification_job_repository.create!).mockRejectedValue(
        make_pg_error("23505", "idx_user_idempotency_active")
      )
      vi.mocked(
        mocks.notification_job_repository.find_by_idempotency!
      ).mockResolvedValue(existing_job)

      await expect(service.create(input)).rejects.toThrow(ApiError)
      await expect(service.create(input)).rejects.toMatchObject({
        statusCode: 409,
      })

      expect(mocks.outbox_repository.create).not.toHaveBeenCalled()
    })

    it("should rethrow original error if duplicate job is not found after constraint violation", async () => {
      const pg_error = make_pg_error("23505", "idx_user_idempotency_active")

      vi.mocked(
        mocks.crypto_service.gen_idempotency_key_fingerprint!
      ).mockReturnValue("hash-xyz")
      vi.mocked(mocks.notification_job_repository.create!).mockRejectedValue(
        pg_error
      )
      vi.mocked(
        mocks.notification_job_repository.find_by_idempotency!
      ).mockResolvedValue(null)

      await expect(service.create(make_create_input())).rejects.toBe(pg_error)
      expect(mocks.outbox_repository.create).not.toHaveBeenCalled()
    })

    it("should rethrow unique constraint error from an unrelated constraint", async () => {
      const pg_error = make_pg_error("23505", "some_other_constraint")

      vi.mocked(
        mocks.crypto_service.gen_idempotency_key_fingerprint!
      ).mockReturnValue("hash-xyz")
      vi.mocked(mocks.notification_job_repository.create!).mockRejectedValue(
        pg_error
      )

      await expect(service.create(make_create_input())).rejects.toBe(pg_error)
      expect(
        mocks.notification_job_repository.find_by_idempotency
      ).not.toHaveBeenCalled()
      expect(mocks.outbox_repository.create).not.toHaveBeenCalled()
    })

    it("should generate fingerprint from channel, payload, priority, and user_id", async () => {
      const input = make_create_input()

      vi.mocked(
        mocks.crypto_service.gen_idempotency_key_fingerprint!
      ).mockReturnValue("hash-xyz")
      vi.mocked(mocks.notification_job_repository.create!).mockResolvedValue(
        make_job()
      )
      vi.mocked(mocks.outbox_repository.create!).mockResolvedValue()

      await service.create(input)

      expect(
        mocks.crypto_service.gen_idempotency_key_fingerprint
      ).toHaveBeenCalledWith({
        channel: input.channel,
        payload: input.payload,
        priority: input.priority,
        user_id: input.user_id,
      })
    })

    it("should throw if repository.create fails", async () => {
      vi.mocked(
        mocks.crypto_service.gen_idempotency_key_fingerprint!
      ).mockReturnValue("hash-xyz")
      vi.mocked(mocks.notification_job_repository.create!).mockRejectedValue(
        new Error("DB connection lost")
      )

      await expect(service.create(make_create_input())).rejects.toThrow(
        "DB connection lost"
      )

      expect(
        mocks.notification_job_repository.find_by_idempotency
      ).not.toHaveBeenCalled()
      expect(mocks.outbox_repository.create).not.toHaveBeenCalled()
    })
  })

  describe("update_status", () => {
    it("should update status and return the updated job", async () => {
      const updated_job = make_job({ status: "processing" })

      vi.mocked(
        mocks.notification_job_repository.update_status!
      ).mockResolvedValue(updated_job)

      const result = await service.update_status("job-uuid-123", "processing")

      expect(result).toEqual(updated_job)
      expect(
        mocks.notification_job_repository.update_status
      ).toHaveBeenCalledWith("job-uuid-123", "processing")
    })

    it("should throw ApiError 404 when job is not found", async () => {
      vi.mocked(
        mocks.notification_job_repository.update_status!
      ).mockResolvedValue(null)

      await expect(
        service.update_status("nonexistent-id", "completed")
      ).rejects.toThrow(ApiError)
      await expect(
        service.update_status("nonexistent-id", "completed")
      ).rejects.toMatchObject({
        statusCode: 404,
      })
    })

    it("should correctly pass all valid statuses to the repository", async () => {
      const statuses = [
        "pending",
        "processing",
        "completed",
        "failed",
        "dead",
      ] as const

      for (const status of statuses) {
        const updated_job = make_job({ status })
        vi.mocked(
          mocks.notification_job_repository.update_status!
        ).mockResolvedValue(updated_job)

        const result = await service.update_status("job-uuid-123", status)

        expect(result.status).toBe(status)
        expect(
          mocks.notification_job_repository.update_status
        ).toHaveBeenCalledWith("job-uuid-123", status)

        vi.mocked(mocks.notification_job_repository.update_status!).mockClear()
      }
    })

    it("should throw if the repository throws unexpectedly", async () => {
      vi.mocked(
        mocks.notification_job_repository.update_status!
      ).mockRejectedValue(new Error("Unexpected DB error"))

      await expect(
        service.update_status("job-uuid-123", "completed")
      ).rejects.toThrow("Unexpected DB error")
    })
  })

  describe("increment_attempts", () => {
    it("should increment attempts by one and return the updated job", async () => {
      const updated_job = make_job({
        attempts: 2,
      })

      vi.mocked(
        mocks.notification_job_repository.increment_attempts!
      ).mockReturnValue(updated_job)

      const result = await service.increment_attempts("job-uuid-123")

      expect(result).toBe(updated_job)
      expect(
        mocks.notification_job_repository.increment_attempts
      ).toHaveBeenCalledWith("job-uuid-123")
    })

    it("should throw ApiError 404 when job is not found", async () => {
      vi.mocked(
        mocks.notification_job_repository.increment_attempts!
      ).mockResolvedValue(null)

      await expect(
        service.increment_attempts("nonexistent-id")
      ).rejects.toThrow(ApiError)
      await expect(
        service.increment_attempts("nonexistent-id")
      ).rejects.toMatchObject({
        statusCode: 404,
      })
    })
  })

  describe("get_by_id", () => {
    it("should return job", async () => {
      const found_job = make_job({
        id: "job-uuid-123",
        channel: "email",
      })

      vi.mocked(mocks.notification_job_repository.get_by_id!).mockResolvedValue(
        found_job
      )

      const result = await service.get_by_id("job-uuid-123")

      expect(mocks.notification_job_repository.get_by_id).toHaveBeenCalledWith(
        "job-uuid-123"
      )

      expect(result).toBe(found_job)
    })

    it("should return null when job not found", async () => {
      vi.mocked(mocks.notification_job_repository.get_by_id!).mockResolvedValue(
        null
      )

      const result = await service.get_by_id("nonexistent-id")

      expect(result).toBeNull()
    })

    it("should throw if the repository throws unexpectedly", async () => {
      vi.mocked(mocks.notification_job_repository.get_by_id!).mockRejectedValue(
        new Error("Unexpected DB error")
      )

      await expect(service.get_by_id("job-uuid-123")).rejects.toThrow(
        "Unexpected DB error"
      )
    })
  })

  describe("get_by_idempotency", () => {
    it("should return job", async () => {
      const found_job = make_job({
        idempotency: "hash-xyz",
        channel: "email",
      })

      vi.mocked(
        mocks.notification_job_repository.get_by_idempotency!
      ).mockResolvedValue(found_job)

      const result = await service.get_by_idempotency("hash-xyz")

      expect(
        mocks.notification_job_repository.get_by_idempotency
      ).toHaveBeenCalledWith("hash-xyz")

      expect(result).toBe(found_job)
    })

    it("should return null when job not found", async () => {
      vi.mocked(
        mocks.notification_job_repository.get_by_idempotency!
      ).mockResolvedValue(null)

      const result = await service.get_by_idempotency("nonexistent-id")

      expect(
        mocks.notification_job_repository.get_by_idempotency!
      ).toHaveBeenCalledWith("nonexistent-id")

      expect(result).toBeNull()
    })

    it("should throw if the repository throws unexpectedly", async () => {
      vi.mocked(
        mocks.notification_job_repository.get_by_idempotency!
      ).mockRejectedValue(new Error("Unexpected DB error"))

      await expect(service.get_by_idempotency("job-uuid-123")).rejects.toThrow(
        "Unexpected DB error"
      )
    })
  })

  describe("get_paginated_jobs_by_user_id", () => {
    it("should return list of jobs and has_more as truthy and next_cursor as string when found become jobs > limit", async () => {
      const jobs: PaginatedNotificationJobs = {
        data: [],
        has_more: true,
        next_cursor: { created_at: "date-time-10", id: "job-uuid-10" },
      }

      for (let i = 1; i <= 11; i++) {
        const job = make_job({
          id: `job-uuid-${i}`,
          created_at: new Date(),
        })
        jobs.data.push(job)
      }

      jobs.next_cursor!.created_at =
        jobs.data[jobs.data.length - 1]!.created_at.toISOString()

      vi.mocked(
        mocks.notification_job_repository.get_paginated_jobs_by_user_id!
      ).mockResolvedValue(jobs.data)

      const result = await service.get_paginated_jobs_by_user_id(
        "user-uuid-123",
        10,
        null
      )

      expect(
        mocks.notification_job_repository.get_paginated_jobs_by_user_id
      ).toHaveBeenCalledWith("user-uuid-123", 10, null)

      expect(result.data).toEqual(jobs.data.slice(0, 10))
      expect(result.has_more).toBeTruthy()
      expect(result.next_cursor).toEqual({
        created_at: jobs.data[jobs.data.length - 1]!.created_at.toISOString(),
        id: "job-uuid-10",
      })
    })
    it("should return data, next_cursor as null and has_more falsy when number job found less than or equal to limit", async () => {
      const jobs: PaginatedNotificationJobs = {
        data: [],
        has_more: false,
        next_cursor: null,
      }

      for (let i = 1; i <= 5; i++) {
        const job = make_job({
          id: `job-uuid-${i}`,
          created_at: new Date(),
        })
        jobs.data.push(job)
      }

      vi.mocked(
        mocks.notification_job_repository.get_paginated_jobs_by_user_id!
      ).mockResolvedValue(jobs.data)

      const result = await service.get_paginated_jobs_by_user_id(
        "user-uuid-123",
        10,
        null
      )

      expect(
        mocks.notification_job_repository.get_paginated_jobs_by_user_id
      ).toHaveBeenCalledWith("user-uuid-123", 10, null)

      expect(result.data).toEqual(jobs.data.slice(0, 10))
      expect(result.has_more).toBeFalsy()
      expect(result.next_cursor).toBeNull()
    })
  })

  describe("delete_job", () => {
    beforeEach(() => {
      vi.mocked(pool.connect).mockResolvedValue(mock_tx as any)
      mock_tx.query.mockResolvedValue({})
      mock_tx.release.mockReset()
    })

    it("should throw 404 when job not found", async () => {
      vi.mocked(
        mocks.notification_job_repository.get_by_id_for_user!
      ).mockResolvedValue(null)

      await expect(
        service.delete_job("job-uuid-123", "user-uuid-123")
      ).rejects.toMatchObject({
        statusCode: 404,
      })
    })

    it("should throw 400 when job is currently processing", async () => {
      vi.mocked(
        mocks.notification_job_repository.get_by_id_for_user!
      ).mockResolvedValue(make_job({ status: "processing" }))
      vi.mocked(
        mocks.notification_job_repository.cancel_if_not_processing!
      ).mockResolvedValue(null)

      await expect(
        service.delete_job("job-uuid-123", "user-uuid-123")
      ).rejects.toMatchObject({
        statusCode: 400,
        message: "Cannot delete a job that is currently processing",
      })

      expect(mocks.notification_queue.remove_email_job).not.toHaveBeenCalled()
    })

    it.each(["pending", "completed", "dead"] as const)(
      "should cancel and remove a %s email job from the queue",
      async (status) => {
        const job = make_job({ channel: "email", status })
        vi.mocked(
          mocks.notification_job_repository.get_by_id_for_user!
        ).mockResolvedValue(job)
        vi.mocked(
          mocks.notification_job_repository.cancel_if_not_processing!
        ).mockResolvedValue({ ...job, status: "cancelled" })
        vi.mocked(
          mocks.notification_queue.remove_email_job!
        ).mockResolvedValue()
        vi.mocked(
          mocks.dead_letter_logs_repository.delete_logs_by_id!
        ).mockResolvedValue(null)
        vi.mocked(
          mocks.delivery_logs_service.delete_logs_by_job_id!
        ).mockResolvedValue()
        vi.mocked(
          mocks.notification_job_repository.delete_job!
        ).mockResolvedValue(job)

        await service.delete_job("job-uuid-123", "user-uuid-123")

        expect(
          mocks.notification_job_repository.cancel_if_not_processing
        ).toHaveBeenCalledWith("job-uuid-123", "user-uuid-123")
        expect(mocks.notification_queue.remove_email_job).toHaveBeenCalledWith(
          "job-uuid-123"
        )
      }
    )

    it("should run deletion in a transaction and release connection", async () => {
      const job = make_job({ status: "pending" })
      vi.mocked(
        mocks.notification_job_repository.get_by_id_for_user!
      ).mockResolvedValue(job)
      vi.mocked(
        mocks.notification_job_repository.cancel_if_not_processing!
      ).mockResolvedValue({ ...job, status: "cancelled" })
      vi.mocked(mocks.notification_queue.remove_email_job!).mockResolvedValue()
      vi.mocked(
        mocks.dead_letter_logs_repository.delete_logs_by_id!
      ).mockResolvedValue(null)
      vi.mocked(
        mocks.delivery_logs_service.delete_logs_by_job_id!
      ).mockResolvedValue()
      vi.mocked(
        mocks.notification_job_repository.delete_job!
      ).mockResolvedValue(job)

      await service.delete_job("job-uuid-123", "user-uuid-123")

      expect(mock_tx.query).toHaveBeenCalledWith("BEGIN")
      expect(mock_tx.query).toHaveBeenCalledWith("COMMIT")
      expect(mock_tx.release).toHaveBeenCalledOnce()
    })

    it("should rollback and release connection when transaction fails", async () => {
      const job = make_job({ status: "pending" })
      vi.mocked(
        mocks.notification_job_repository.get_by_id_for_user!
      ).mockResolvedValue(job)
      vi.mocked(
        mocks.notification_job_repository.cancel_if_not_processing!
      ).mockResolvedValue({ ...job, status: "cancelled" })
      vi.mocked(mocks.notification_queue.remove_email_job!).mockResolvedValue()
      vi.mocked(
        mocks.dead_letter_logs_repository.delete_logs_by_id!
      ).mockRejectedValue(new Error("DB error"))

      await expect(
        service.delete_job("job-uuid-123", "user-uuid-123")
      ).rejects.toMatchObject({
        statusCode: 500,
      })

      expect(mock_tx.query).toHaveBeenCalledWith("ROLLBACK")
      expect(mock_tx.release).toHaveBeenCalledOnce()
    })
  })

  describe("get_stats", () => {
    it("should return stats", async () => {
      const stats: Stats = {
        summary: {
          total_proccessed_jobs: 1,
          total_success: 1,
          total_failed: 1,
          success_rate: 1,
        },
        backlog: {
          pending: 2,
          processing: 2,
          dead_letter_queues: 2,
        },
        live_queue_stats: {
          email_queue: {
            waiting: 3,
            active: 3,
            delayed: 3,
          },
        },
        channel_break_down: {
          email: {
            success: 4,
            failed: 4,
            success_rate_percent: 4,
          },
        },
      }

      vi.mocked(mocks.notification_job_repository.get_stats!).mockResolvedValue(
        stats
      )

      const result = await service.get_stats("user-uuid-123")

      expect(mocks.notification_job_repository.get_stats).toHaveBeenCalledWith(
        "user-uuid-123"
      )
      expect(result).toEqual(stats)
    })
  })
})
