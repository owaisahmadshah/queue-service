import { delay, inject, injectable } from "tsyringe"

import { DeadLetterLogsRepository } from "../repositories/dead-letter-logs-repository.js"
import { NotificationJobService } from "./notification-job-service.js"
import type {
  DeadLetterLogResponse,
  PaginatedDeadLetterLogsResponse,
} from "../types/dead-letter-logs-type.js"
import { ApiError } from "../utils/api-error.js"
import type { PoolClient } from "pg"
import type { NotificationJobResponse } from "../types/notification-job-type.js"

@injectable()
export class DeadLetterLogsService {
  constructor(
    @inject(DeadLetterLogsRepository)
    private dead_letter_log_repository: DeadLetterLogsRepository,
    @inject(delay(() => NotificationJobService))
    private notification_service: NotificationJobService
  ) {}

  async move_to_dead_letter_log(id: string, reason: string) {
    const job = await this.notification_service.get_by_id(id)

    if (!job) {
      throw new ApiError(404, `Job with id ${id} not found`)
    }

    return await this.dead_letter_log_repository.create({
      failure_reason: reason,
      original_job_id: id,
      channel: job.channel,
      payload: job.payload,
      final_error: reason,
    })
  }

  async get_logs_by_original_job_id(original_job_id: string) {
    return await this.dead_letter_log_repository.get_logs_by_original_job_id(
      original_job_id
    )
  }

  async get_all_logs(
    id: string,
    limit: number,
    cursor: { died_at: string; id: string } | null
  ): Promise<PaginatedDeadLetterLogsResponse> {
    const dead_letter_logs = await this.dead_letter_log_repository.get_all_logs(
      id,
      limit,
      cursor
    )

    const has_more = dead_letter_logs.length > limit
    const logs = has_more ? dead_letter_logs.slice(0, limit) : dead_letter_logs

    const next_cursor =
      has_more && logs.length > 0
        ? { died_at: logs.at(-1)!.died_at.toISOString(), id: logs.at(-1)!.id }
        : null

    return { data: logs, has_more, next_cursor }
  }

  async get_log_by_id(
    id: string,
    user_id: string
  ): Promise<DeadLetterLogResponse> {
    const log = await this.dead_letter_log_repository.get_log_by_id(id, user_id)

    if (!log) {
      throw new ApiError(404, "Dead letter log not found")
    }

    return log
  }

  async delete_log_by_job_id(id: string, user_id: string) {
    const deleted_log = await this.dead_letter_log_repository.delete_log_by_id(
      id,
      user_id
    )

    if (!deleted_log) {
      throw new ApiError(404, "Dead letter log not found")
    }

    return deleted_log
  }

  async delete_logs_by_job_id(job_id: string, tx?: PoolClient): Promise<void> {
    await this.dead_letter_log_repository.delete_logs_by_id(job_id, tx)
  }

  async replay_dead_letter(
    dlq_id: string,
    user_id: string
  ): Promise<NotificationJobResponse> {
    const dlq_record = await this.dead_letter_log_repository.get_log_by_id(
      dlq_id,
      user_id
    )

    if (!dlq_record) {
      throw new ApiError(404, "Dead letter log record not found.")
    }

    const original_job = await this.notification_service.get_by_id(
      dlq_record.original_job_id
    )

    if (!original_job) {
      throw new ApiError(404, "Original parent job metadata missing.")
    }

    const replayed_job = await this.notification_service.create({
      user_id: original_job.user_id,
      channel: dlq_record.channel,
      payload: dlq_record.payload,
      priority: original_job.priority,
      max_attempts: original_job.max_attempts,
      idempotency_key: `replay_${dlq_id}_${Date.now()}`,
      scheduled_at: null,
    })

    await this.dead_letter_log_repository.delete_log_by_id(dlq_id, user_id)

    return replayed_job
  }
}
