import { describe, it, expect, beforeEach, vi } from "vitest"
import { DeliveryLogsService } from "../../../services/delivery-logs-service.js"
import { make_delivery_logs_repository } from "../../__mocks__/repositories.js"
import type { DeliveryLogsRepository } from "../../../repositories/delivery-logs-repository.js"
import { ApiError } from "../../../utils/api-error.js"

const make_log = (overrides: Record<string, any> = {}) => ({
  id: "log-uuid-123",
  job_id: "job-uuid-123",
  attempt: 1,
  status: "completed",
  error: null,
  duration_ms: 200,
  attempted_at: new Date("2025-01-01T00:00:00Z"),
  ...overrides,
})

const make_mocks = () => ({
  deliver_log_repository:
    make_delivery_logs_repository() as DeliveryLogsRepository,
})

const make_service = (mocks: ReturnType<typeof make_mocks>) => {
  return new DeliveryLogsService(mocks.deliver_log_repository)
}

describe("DeliveryLogsService", () => {
  let mocks: ReturnType<typeof make_mocks>
  let service: DeliveryLogsService

  beforeEach(() => {
    mocks = make_mocks()
    service = make_service(mocks)
  })

  describe("create_log", () => {
    it("should create and return a log", async () => {
      const log = make_log()
      vi.mocked(mocks.deliver_log_repository.create!).mockResolvedValue(
        log as any
      )

      const result = await service.create_log(log as any)

      expect(result).toEqual(log)
      expect(mocks.deliver_log_repository.create).toHaveBeenCalledWith(log)
    })
  })

  describe("get_logs_by_job_id", () => {
    it("should return paginated logs with has_more true and next_cursor when logs exceed limit", async () => {
      const logs = Array.from({ length: 11 }, (_, i) =>
        make_log({ id: `log-uuid-${i + 1}`, attempt: i + 1 })
      )

      vi.mocked(
        mocks.deliver_log_repository.get_logs_by_job_id!
      ).mockResolvedValue(logs as any)

      const result = await service.get_logs_by_job_id(
        "job-uuid-123",
        "user-uuid-456",
        10,
        null
      )

      expect(result.data).toHaveLength(10)
      expect(result.has_more).toBe(true)
      expect(result.next_cursor).toEqual({
        attempt: logs[9]!.attempt,
        id: logs[9]!.id,
      })
    })

    it("should return all logs with has_more false and next_cursor null when logs within limit", async () => {
      const logs = Array.from({ length: 5 }, (_, i) =>
        make_log({ id: `log-uuid-${i + 1}`, attempt: i + 1 })
      )

      vi.mocked(
        mocks.deliver_log_repository.get_logs_by_job_id!
      ).mockResolvedValue(logs as any)

      const result = await service.get_logs_by_job_id(
        "job-uuid-123",
        "user-uuid-456",
        10,
        null
      )

      expect(result.data).toHaveLength(5)
      expect(result.has_more).toBe(false)
      expect(result.next_cursor).toBeNull()
    })

    it("should pass cursor to repository when provided", async () => {
      const cursor = { attempted_at: "2025-01-01T00:00:00Z", id: "log-uuid-1" }
      vi.mocked(
        mocks.deliver_log_repository.get_logs_by_job_id!
      ).mockResolvedValue([])

      await service.get_logs_by_job_id(
        "job-uuid-123",
        "user-uuid-456",
        10,
        cursor
      )

      expect(
        mocks.deliver_log_repository.get_logs_by_job_id
      ).toHaveBeenCalledWith("job-uuid-123", "user-uuid-456", 10, cursor)
    })
  })

  describe("get_log_by_id", () => {
    it("should return log when found", async () => {
      const log = make_log()
      vi.mocked(mocks.deliver_log_repository.get_log_by_id!).mockResolvedValue(
        log as any
      )

      const result = await service.get_log_by_id(
        "log-uuid-123",
        "user-uuid-456"
      )

      expect(result).toEqual(log)
      expect(mocks.deliver_log_repository.get_log_by_id).toHaveBeenCalledWith(
        "log-uuid-123",
        "user-uuid-456"
      )
    })

    it("should throw ApiError 404 when not found", async () => {
      vi.mocked(mocks.deliver_log_repository.get_log_by_id!).mockResolvedValue(
        null
      )

      await expect(
        service.get_log_by_id("wrong-id", "user-uuid-456")
      ).rejects.toThrow(ApiError)
      await expect(
        service.get_log_by_id("wrong-id", "user-uuid-456")
      ).rejects.toMatchObject({
        statusCode: 404,
        message: "Delivery log not found",
      })
    })
  })

  describe("delete_logs_by_job_id", () => {
    it("should call repository with job_id and optional tx", async () => {
      vi.mocked(
        mocks.deliver_log_repository.delete_logs_by_job_id!
      ).mockResolvedValue()

      await service.delete_logs_by_job_id("job-uuid-123")

      expect(
        mocks.deliver_log_repository.delete_logs_by_job_id
      ).toHaveBeenCalledWith("job-uuid-123", undefined)
    })
  })
})
