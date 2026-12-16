import { describe, it, expect, beforeEach, vi } from "vitest"
import { make_dead_letter_logs_repository } from "../../__mocks__/repositories.js"
import { make_notification_job_service } from "../../__mocks__/services.js"
import { DeadLetterLogsRepository } from "../../../repositories/dead-letter-logs-repository.js"
import type { NotificationJobService } from "../../../services/notification-job-service.js"
import { DeadLetterLogsService } from "../../../services/dead-letter-logs-service.js"
import type { DeadLetterLogResponse } from "../../../types/dead-letter-logs-type.js"

const make_create_log: any = (
  overrides: ReturnType<typeof make_create_log> = {}
): any => ({
  id: "job-uuid-123",
  reason: "failure-reason",
  ...overrides,
})

const make_log = (overrides: Record<string, any> = {}) => ({
  id: "job-uuid-123",
  original_job_id: "org-uuid-123",
  channel: "email",
  payload: {
    to: "someone",
    subject: "subject",
    html: "body.....",
  },
  failure_reason: "failure-reason",
  final_error: "final-error",
  died_at: new Date("2025-01-01T00:00:00Z"),
  ...overrides,
})

const make_mocks = () => ({
  dead_letter_log_repository:
    make_dead_letter_logs_repository() as DeadLetterLogsRepository,
  notification_service:
    make_notification_job_service() as NotificationJobService,
})

const make_service = (mocks: ReturnType<typeof make_mocks>) => {
  return new DeadLetterLogsService(
    mocks.dead_letter_log_repository,
    mocks.notification_service
  )
}

describe("DeadLetterLogsService", () => {
  let mocks: ReturnType<typeof make_mocks>
  let service: DeadLetterLogsService

  beforeEach(() => {
    mocks = make_mocks()
    service = make_service(mocks)
  })

  describe("move_to_dead_letter_log", () => {
    it("should move notification job to dead letter logs and return", async () => {
      const input = make_create_log()
      const created_log = make_log()

      vi.mocked(mocks.notification_service.get_by_id!).mockResolvedValue({
        id: "notification-uuid-123",
        payload: {
          to: "some-email",
          subject: "abc",
          html: "xyz",
        },
      } as any)
      vi.mocked(mocks.dead_letter_log_repository.create!).mockResolvedValue(
        created_log as DeadLetterLogResponse
      )

      const result = await service.move_to_dead_letter_log(
        input.id,
        input.reason
      )

      expect(result).toEqual(created_log)
      expect(mocks.notification_service.get_by_id).toHaveBeenCalledWith(
        input.id
      )
    })

    it("should throw Error when job not found", async () => {
      vi.mocked(mocks.notification_service.get_by_id!).mockResolvedValue(null)

      await expect(
        service.move_to_dead_letter_log("wrong-id", "reason")
      ).rejects.toMatchObject({
        statusCode: 404,
        message: "Job with id wrong-id not found",
      })
    })
  })

  describe("get_logs_by_original_job_id", async () => {
    it("should return a job's dead letters", async () => {
      const logs: DeadLetterLogResponse[] = []

      for (let i = 0; i < 5; i++) {
        const log: DeadLetterLogResponse = make_log() as DeadLetterLogResponse
        logs.push(log)
      }

      vi.mocked(
        mocks.dead_letter_log_repository.get_logs_by_original_job_id
      ).mockResolvedValue(logs)

      const result = await service.get_logs_by_original_job_id("job-uuid-123")

      expect(result).toEqual(logs)
    })
  })

  describe("get_all_logs", () => {
    it("should return paginated dead logs", async () => {
      const logs: DeadLetterLogResponse[] = []

      for (let i = 1; i <= 11; i++) {
        const log: DeadLetterLogResponse = make_log({
          id: `job-uuid-${i}`,
        }) as DeadLetterLogResponse
        logs.push(log)
      }

      const paginated_logs = {
        data: logs.slice(0, 10),
        next_cursor: {
          died_at: logs.at(9)!.died_at.toISOString(),
          id: "job-uuid-10",
        },
        has_more: true,
      }

      vi.mocked(
        mocks.dead_letter_log_repository.get_all_logs
      ).mockResolvedValue(logs)

      const result = await service.get_all_logs("user-uuid-123", 10, null)

      expect(result).toEqual(paginated_logs)
    })
  })
  describe("get_log_by_id", () => {
    it("should return log when found", async () => {
      const log = make_log()

      vi.mocked(
        mocks.dead_letter_log_repository.get_log_by_id!
      ).mockResolvedValue(log as DeadLetterLogResponse)

      const result = await service.get_log_by_id(
        "job-uuid-123",
        "user-uuid-456"
      )

      expect(result).toEqual(log)
      expect(
        mocks.dead_letter_log_repository.get_log_by_id
      ).toHaveBeenCalledWith("job-uuid-123", "user-uuid-456")
    })

    it("should throw ApiError 404 when log not found", async () => {
      vi.mocked(
        mocks.dead_letter_log_repository.get_log_by_id!
      ).mockResolvedValue(null)

      await expect(
        service.get_log_by_id("wrong-id", "user-uuid-456")
      ).rejects.toMatchObject({
        statusCode: 404,
      })

      expect(
        mocks.dead_letter_log_repository.get_log_by_id
      ).toHaveBeenCalledWith("wrong-id", "user-uuid-456")
    })

    it("should throw ApiError 404 when the log belongs to another user", async () => {
      // the repository filters on user_id, so a foreign log resolves to null
      vi.mocked(
        mocks.dead_letter_log_repository.get_log_by_id!
      ).mockResolvedValue(null)

      await expect(
        service.get_log_by_id("job-uuid-123", "user-uuid-other")
      ).rejects.toMatchObject({
        statusCode: 404,
      })

      expect(
        mocks.dead_letter_log_repository.get_log_by_id
      ).toHaveBeenCalledWith("job-uuid-123", "user-uuid-other")
    })
  })

  describe("get_all_logs", () => {
    it("should return next_cursor as null and has_more falsy when logs less than or equal to limit", async () => {
      const logs: DeadLetterLogResponse[] = []

      for (let i = 1; i <= 5; i++) {
        logs.push(make_log({ id: `job-uuid-${i}` }) as DeadLetterLogResponse)
      }

      vi.mocked(
        mocks.dead_letter_log_repository.get_all_logs
      ).mockResolvedValue(logs)

      const result = await service.get_all_logs("user-uuid-123", 10, null)

      expect(result.data).toEqual(logs)
      expect(result.has_more).toBeFalsy()
      expect(result.next_cursor).toBeNull()
    })

    it("should pass cursor to repository when provided", async () => {
      const cursor = { died_at: "2025-01-01T00:00:00Z", id: "job-uuid-1" }

      vi.mocked(
        mocks.dead_letter_log_repository.get_all_logs
      ).mockResolvedValue([])

      await service.get_all_logs("user-uuid-123", 10, cursor)

      expect(
        mocks.dead_letter_log_repository.get_all_logs
      ).toHaveBeenCalledWith("user-uuid-123", 10, cursor)
    })
  })

  describe("replay_dead_letter", () => {
    it("should replay job, create new job, delete dlq record and return replayed job", async () => {
      const dlq_log = make_log({ id: "dlq-uuid-123" })
      const original_job = {
        id: "org-uuid-123",
        user_id: "user-uuid-456",
        channel: "email",
        priority: 1,
        max_attempts: 3,
        payload: { to: "a@b.com", subject: "x", html: "y" },
      }
      const replayed_job = { id: "new-job-uuid" }

      vi.mocked(
        mocks.dead_letter_log_repository.get_log_by_id!
      ).mockResolvedValue(dlq_log as DeadLetterLogResponse)
      vi.mocked(mocks.notification_service.get_by_id!).mockResolvedValue(
        original_job as any
      )
      vi.mocked(mocks.notification_service.create!).mockResolvedValue(
        replayed_job as any
      )
      vi.mocked(
        mocks.dead_letter_log_repository.delete_log_by_id!
      ).mockResolvedValue({} as any)

      const result = await service.replay_dead_letter(
        "dlq-uuid-123",
        "user-uuid-456"
      )

      expect(result).toEqual(replayed_job)
      expect(
        mocks.dead_letter_log_repository.get_log_by_id
      ).toHaveBeenCalledWith("dlq-uuid-123", "user-uuid-456")

      expect(mocks.notification_service.create).toHaveBeenCalledWith(
        expect.objectContaining({
          user_id: original_job.user_id,
          channel: dlq_log.channel,
          payload: dlq_log.payload,
          priority: original_job.priority,
          max_attempts: original_job.max_attempts,
        })
      )

      expect(mocks.notification_service.create).toHaveBeenCalledWith(
        expect.objectContaining({
          idempotency_key: expect.stringContaining("replay_dlq-uuid-123_"),
        })
      )

      expect(
        mocks.dead_letter_log_repository.delete_log_by_id
      ).toHaveBeenCalledWith("dlq-uuid-123", "user-uuid-456")
    })

    it("should throw 404 when dlq record not found", async () => {
      vi.mocked(
        mocks.dead_letter_log_repository.get_log_by_id!
      ).mockResolvedValue(null)

      await expect(
        service.replay_dead_letter("wrong-id", "user-uuid-456")
      ).rejects.toMatchObject({ statusCode: 404 })

      expect(mocks.notification_service.create).not.toHaveBeenCalled()
    })

    it("should throw 404 when original job metadata missing", async () => {
      vi.mocked(
        mocks.dead_letter_log_repository.get_log_by_id!
      ).mockResolvedValue(make_log() as DeadLetterLogResponse)
      vi.mocked(mocks.notification_service.get_by_id!).mockResolvedValue(null)

      await expect(
        service.replay_dead_letter("dlq-uuid-123", "user-uuid-456")
      ).rejects.toMatchObject({ statusCode: 404 })

      expect(mocks.notification_service.create).not.toHaveBeenCalled()
    })

    it("should not delete dlq record if job creation fails", async () => {
      const dlq_log = make_log()
      const original_job = {
        id: "org-uuid-123",
        user_id: "user-uuid-456",
        channel: "email",
        priority: 1,
        max_attempts: 3,
        payload: {},
      }

      vi.mocked(
        mocks.dead_letter_log_repository.get_log_by_id!
      ).mockResolvedValue(dlq_log as DeadLetterLogResponse)
      vi.mocked(mocks.notification_service.get_by_id!).mockResolvedValue(
        original_job as any
      )
      vi.mocked(mocks.notification_service.create!).mockRejectedValue(
        new Error("Queue down")
      )

      await expect(
        service.replay_dead_letter("dlq-uuid-123", "user-uuid-456")
      ).rejects.toThrow("Queue down")

      expect(
        mocks.dead_letter_log_repository.delete_log_by_id
      ).not.toHaveBeenCalled()
    })
  })

  describe("delete_logs_by_job_id", () => {
    it("should call repository with job_id and optional tx", async () => {
      vi.mocked(
        mocks.dead_letter_log_repository.delete_logs_by_id!
      ).mockResolvedValue({} as any)

      await service.delete_logs_by_job_id("job-uuid-123")

      expect(
        mocks.dead_letter_log_repository.delete_logs_by_id
      ).toHaveBeenCalledWith("job-uuid-123", undefined)
    })
  })

  describe("delete_log_by_job_id", () => {
    it("should delete and return the log by id", async () => {
      const log = make_log() as DeadLetterLogResponse
      vi.mocked(
        mocks.dead_letter_log_repository.delete_log_by_id!
      ).mockResolvedValue(log)

      await expect(
        service.delete_log_by_job_id(log.id, "user-uuid-456")
      ).resolves.toEqual(log)
      expect(
        mocks.dead_letter_log_repository.delete_log_by_id
      ).toHaveBeenCalledWith(log.id, "user-uuid-456")
    })

    it("should throw ApiError 404 when the log does not exist", async () => {
      vi.mocked(
        mocks.dead_letter_log_repository.delete_log_by_id!
      ).mockResolvedValue(null)

      await expect(
        service.delete_log_by_job_id("wrong-id", "user-uuid-456")
      ).rejects.toMatchObject({
        statusCode: 404,
        message: "Dead letter log not found",
      })
    })
  })
})
