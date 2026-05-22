import { inject, injectable } from "tsyringe"
import type { JobsOptions } from "bullmq"

import type {
  CreateNotificationJob,
  NotificationJobResponse,
  NotificationJobStatus,
  PaginatedNotificationJobs,
} from "../types/notification_job-type.js"

import { NotificationJobRepository } from "../repositories/notification_job-repository.js"
import { CryptoService } from "./crypto-service.js"
import { ApiError } from "../utils/api-error.js"
import { NotificationQueue } from "../queues/notification-queue.js"
import { DeliveryLogsService } from "./delivery-logs-service.js"
import { DeadLetterLogsService } from "./dead-letter-logs-services.js"
import { pool } from "../db/pool.js"

@injectable()
export class NotificationJobService {
  constructor(
    @inject(NotificationJobRepository)
    private notification_job_repository: NotificationJobRepository,
    @inject(CryptoService)
    private crypto_service: CryptoService,
    @inject(NotificationQueue)
    private notification_queue: NotificationQueue,
    @inject(DeliveryLogsService)
    private delivery_logs_service: DeliveryLogsService,
    @inject(DeadLetterLogsService)
    private dead_letter_logs_service: DeadLetterLogsService
  ) {}

  async create(
    data: Omit<CreateNotificationJob, "status">
  ): Promise<NotificationJobResponse> {
    // If someone intentionally want to add two exact same jobs it will return the existing job
    // Fix it
    const current_request_hash =
      this.crypto_service.gen_idempotency_key_fingerprint({
        channel: data.channel,
        payload: data.payload,
        priority: data.priority,
        user_id: data.user_id!,
      })

    const existing_job =
      await this.notification_job_repository.find_by_idempotency(
        data.user_id!,
        data.idempotency_key
      )

    if (existing_job) {
      if (existing_job.request_hash === current_request_hash) {
        return existing_job
      } else {
        throw new ApiError(
          409,
          "Idempotency key collision: This key is already assigned to a different request payload."
        )
      }
    }

    const created_job = await this.notification_job_repository.create({
      ...data,
      user_id: data.user_id!,
      request_hash: current_request_hash,
      status: "pending",
    })

    const payload: Partial<NotificationJobResponse> = {
      id: created_job.id,
      channel: created_job.channel,
      payload: created_job.payload,
      priority: created_job.priority,
    }

    const job_options: JobsOptions = {
      attempts: created_job.max_attempts,
      backoff: {
        type: "exponential",
        delay: 60000, // 1 minute
      },
      jobId: created_job.id,
    }

    if (created_job.channel === "email") {
      await this.notification_queue.add_email_job(payload, job_options)
    }

    return created_job
  }

  async update_status(id: string, status: NotificationJobStatus) {
    const updated_notification_job =
      await this.notification_job_repository.update_status(id, status)

    if (!updated_notification_job) {
      throw new ApiError(404, "Notification Job not found")
    }

    return updated_notification_job
  }

  async increment_attempts(id: string) {
    const incremented_job =
      await this.notification_job_repository.increment_attempts(id)

    if (!incremented_job) {
      throw new ApiError(404, "Notification Job not found")
    }

    return incremented_job
  }

  async get_by_id(id: string): Promise<NotificationJobResponse | null> {
    const job = await this.notification_job_repository.get_by_id(id)
    return job
  }

  async get_by_idempotency(
    key: string
  ): Promise<NotificationJobResponse | null> {
    const job = await this.notification_job_repository.get_by_idempotency(key)

    return job
  }

  async get_paginated_jobs_by_user_id(
    user_id: string,
    limit: number,
    cursor?: { created_at: string; id: string } | null
  ): Promise<PaginatedNotificationJobs> {
    const jobs =
      await this.notification_job_repository.get_paginated_jobs_by_user_id(
        user_id,
        limit,
        cursor
      )

    const has_more = jobs.length > limit

    const sliced_jobs = has_more ? jobs.slice(0, limit) : jobs

    const next_cursor =
      has_more && sliced_jobs.length > 0
        ? {
            created_at: sliced_jobs.at(-1)!.created_at.toISOString(),
            id: sliced_jobs.at(-1)!.id,
          }
        : null

    return {
      data: sliced_jobs,
      has_more,
      next_cursor,
    }
  }

  async delete_job(id: string) {
    const job = await this.notification_job_repository.get_by_id(id)

    if (!job) {
      throw new ApiError(404, "Job not found")
    }

    if (job.status === "processing") {
      throw new ApiError(
        400,
        "Cannot delete a job that is currently processing"
      )
    }
    if (job.channel === "email") {
      await this.notification_queue.remove_email_job(id)
    }

    const tx = await pool.connect()

    try {
      await tx.query("BEGIN")

      await this.dead_letter_logs_service.delete_logs_by_job_id(id, tx)
      await this.delivery_logs_service.delete_logs_by_job_id(id, tx)
      await this.notification_job_repository.delete_job(id, tx)

      await tx.query("COMMIT")
    } catch (error) {
      await tx.query("ROLLBACK")
      throw new ApiError(
        500,
        "Internal Server Error: Database transaction failed during record deletion.",
        [error]
      )
    } finally {
      tx.release()
    }
  }

  async get_stats(id: string) {
    const stats = await this.notification_job_repository.get_stats(id)

    return stats
  }
}
