import { inject, injectable } from "tsyringe"

import type {
  CreateNotificationJob,
  NotificationJobResponse,
  NotificationJobStatus,
  PaginatedNotificationJobs,
} from "../types/notification-job-type.js"

import { NotificationJobRepository } from "../repositories/notification-job-repository.js"
import { CryptoService } from "./crypto-service.js"
import { ApiError } from "../utils/api-error.js"
import { NotificationQueue } from "../queues/notification-queue.js"
import { DeliveryLogsService } from "./delivery-logs-service.js"
import { DeadLetterLogsRepository } from "../repositories/dead-letter-logs-repository.js"
import { pool, with_transaction } from "../db/pool.js"
import { OutboxRepository } from "../repositories/outbox-jobs-repository.js"
import { EmailProviderService } from "./email-provider-service.js"
import { is_postgres_error } from "../types/postgres-error-type.js"
import logger from "../utils/logger.js"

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
    @inject(DeadLetterLogsRepository)
    private dead_letter_logs_repository: DeadLetterLogsRepository,
    @inject(OutboxRepository)
    private outbox_repository: OutboxRepository,
    @inject(EmailProviderService)
    private email_provider_service: EmailProviderService
  ) {}

  async create(
    data: Omit<CreateNotificationJob, "status">
  ): Promise<NotificationJobResponse> {
    const current_request_hash =
      this.crypto_service.gen_idempotency_key_fingerprint({
        channel: data.channel,
        payload: data.payload,
        priority: data.priority,
        user_id: data.user_id!,
        ...(data.scheduled_at
          ? { scheduled_at: new Date(data.scheduled_at).toISOString() }
          : {}),
      })

    try {
      // Users with default providers are allowed to create jobs
      if (data.channel === "email") {
        const default_provider =
          await this.email_provider_service.find_default_by_user_id(
            data.user_id!
          )

        if (!default_provider) {
          throw new ApiError(
            400,
            "No default email provider configured for this account"
          )
        }
      }

      const created_job = await with_transaction(async (tx) => {
        const job = await this.notification_job_repository.create(
          {
            ...data,
            user_id: data.user_id!,
            request_hash: current_request_hash,
            status: "pending",
          },
          tx
        )
        await this.outbox_repository.create(job.id, tx)
        return job
      })

      logger.info("Notification job created", {
        job_id: created_job.id,
        channel: created_job.channel,
        user_id: created_job.user_id,
        priority: created_job.priority,
      })

      return created_job
    } catch (error) {
      if (
        is_postgres_error(error) &&
        error.code === "23505" &&
        error.constraint === "idx_user_idempotency_active"
      ) {
        const existing_job =
          await this.notification_job_repository.find_by_idempotency(
            data.user_id!,
            data.idempotency_key
          )

        if (!existing_job) {
          throw error
        }

        if (existing_job.request_hash === current_request_hash) {
          logger.info("Idempotent request returned existing job", {
            job_id: existing_job.id,
            channel: existing_job.channel,
            user_id: data.user_id,
          })

          return existing_job
        }

        throw new ApiError(
          409,
          "Idempotency key collision: This key is already assigned to a different request payload."
        )
      }

      throw error
    }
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

  async delete_job(id: string, user_id: string) {
    const job = await this.notification_job_repository.get_by_id_for_user(
      id,
      user_id
    )

    if (!job) {
      throw new ApiError(404, "Job not found")
    }

    const cancelled_job =
      await this.notification_job_repository.cancel_if_not_processing(
        id,
        user_id
      )

    if (!cancelled_job) {
      throw new ApiError(
        400,
        "Cannot delete a job that is currently processing"
      )
    }

    if (job.channel === "email") {
      await this.notification_queue.remove_email_job(id)
    } else {
      await this.notification_queue.remove_webhook_job(id)
    }

    const tx = await pool.connect()

    try {
      await tx.query("BEGIN")

      await this.dead_letter_logs_repository.delete_logs_by_id(id, tx)
      await this.delivery_logs_service.delete_logs_by_job_id(id, tx)
      await this.notification_job_repository.delete_job(id, user_id, tx)

      logger.info("Notification job deleted", {
        job_id: id,
        channel: job.channel,
        user_id,
      })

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

  async get_by_id_for_user(
    id: string,
    user_id: string
  ): Promise<NotificationJobResponse | null> {
    return await this.notification_job_repository.get_by_id_for_user(
      id,
      user_id
    )
  }

  async claim_for_processing(id: string) {
    return await this.notification_job_repository.claim_for_processing(id)
  }
}
