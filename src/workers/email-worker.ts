import { Job, UnrecoverableError, Worker } from "bullmq"
import { inject, injectable } from "tsyringe"
import { Redis } from "ioredis"

import { NotificationJobService } from "../services/notification-job-service.js"
import { QUEUE_NAMES } from "../queues/queue-names.js"
import { DeliveryLogsService } from "../services/delivery-logs-service.js"
import { ApiError } from "../utils/api-error.js"
import logger from "../utils/logger.js"
import { DeadLetterLogsService } from "../services/dead-letter-logs-service.js"
import type { EmailProviderType } from "../types/email-provider-type.js"
import type { EmailProviderPort } from "../ports/notification-channel.port.js"
import { EmailProviderService } from "../services/email-provider-service.js"
import { PermanentDeliveryError } from "../utils/permanent-delivery-error.js"
import {
  job_attempts_total,
  job_failures_total,
  job_duration_seconds,
} from "../utils/metrics.js"

@injectable()
export class EmailWorker {
  private worker: Worker

  constructor(
    @inject(NotificationJobService)
    private notification_job_service: NotificationJobService,
    @inject(DeliveryLogsService)
    private delivery_logs_service: DeliveryLogsService,
    @inject("RedisClient")
    private redis_connection: Redis,
    @inject(DeadLetterLogsService)
    private dead_letter_logs_service: DeadLetterLogsService,
    @inject(EmailProviderService)
    private email_provider_service: EmailProviderService,
    @inject("EmailAdapters")
    private email_adapters: Map<EmailProviderType, EmailProviderPort>
  ) {
    this.worker = new Worker(
      QUEUE_NAMES.EMAIL,
      async (job: Job) => {
        const job_id = job.data.id
        const attempt = job.attemptsMade + 1
        const job_logger = logger.child({
          job_id,
          channel: "email",
          attempt,
        })

        const current_job =
          await this.notification_job_service.get_by_id(job_id)

        if (
          !current_job ||
          ["completed", "dead"].includes(current_job.status)
        ) {
          return
        }

        if (
          !(await this.run_for_existing_job(job_id, async () => {
            await this.notification_job_service.update_status(
              job_id,
              "processing"
            )
            await this.notification_job_service.increment_attempts(job_id)
            job_attempts_total.inc({ channel: "email" })
            job_logger.info("Processing job")
          }))
        ) {
          return
        }

        const start_time = Date.now()

        try {
          const credentials =
            await this.email_provider_service.find_default_by_user_id(
              current_job.user_id
            )

          if (!credentials) {
            throw new PermanentDeliveryError(
              "No default email provider configured for this account"
            )
          }

          const { provider, api_key, default_from_email } = credentials

          const adapter = this.email_adapters.get(provider)

          if (!adapter) {
            throw new PermanentDeliveryError(
              `Unsupported email provider: ${provider}`
            )
          }

          await adapter.send(
            {
              from: job.data.payload.from,
              to: job.data.payload.to,
              subject: job.data.payload.subject,
              html: job.data.payload.html,
            },
            {
              api_key,
              default_from_email,
            }
          )

          if (
            !(await this.run_for_existing_job(job_id, () =>
              this.notification_job_service.update_status(job_id, "completed")
            ))
          ) {
            return
          }

          // Already sent: nothing below may fail the job, or it sends again
          try {
            await this.delivery_logs_service.create_log({
              job_id,
              attempt: job.attemptsMade + 1,
              status: "completed",
              duration_ms: Date.now() - start_time,
              attempted_at: new Date(),
            })
          } catch (error) {
            job_logger.error("Failed to record delivery log", { error })
          }

          job_duration_seconds.observe(
            { channel: "email", status: "completed" },
            (Date.now() - start_time) / 1000
          )

          job_logger.info("Job delivered", {
            duration_ms: Date.now() - start_time,
          })
        } catch (error) {
          const is_permanent = error instanceof PermanentDeliveryError

          job_duration_seconds.observe(
            { channel: "email", status: "failed" },
            (Date.now() - start_time) / 1000
          )
          job_failures_total.inc({
            channel: "email",
            failure_type: is_permanent ? "permanent" : "retryable",
          })

          if (
            !(await this.run_for_existing_job(job_id, () =>
              this.notification_job_service.update_status(job_id, "failed")
            ))
          ) {
            return
          }

          const message =
            error instanceof Error ? error.message : "Unknown error"

          await this.delivery_logs_service.create_log({
            job_id,
            attempt: job.attemptsMade + 1,
            status: "failed",
            error: message,
            duration_ms: Date.now() - start_time,
            attempted_at: new Date(),
          })

          job_logger.error("Job attempt failed", {
            error: message,
            is_permanent,
            duration_ms: Date.now() - start_time,
          })

          if (
            is_permanent ||
            job.attemptsMade + 1 >= (job.opts?.attempts ?? 1)
          ) {
            await this.dead_letter(job_id, message)
            logger.error("Job moved to dead letter queue", {
              job_id,
              channel: "email",
              reason: message,
            })
          }

          if (is_permanent) {
            throw new UnrecoverableError(message)
          }

          throw error
        }
      },
      {
        connection: this.redis_connection,
      }
    )
  }

  get instance(): Worker {
    return this.worker
  }

  /**
   * Runs a job mutation only if the job still exists in PostgreSQL.
   *
   * A user can delete a job right after the worker's initial `get_by_id` check.
   * Without this guard, a 404 from `update_status` or `increment_attempts` would
   * look like a delivery failure and cause BullMQ to retry a deleted job.
   *
   * Returns `true` on success, `false` if the job was deleted (skip quietly),
   * and rethrows all other errors so BullMQ retries them as usual.
   */
  private async run_for_existing_job(
    job_id: string,
    operation: () => Promise<unknown>
  ): Promise<boolean> {
    try {
      await operation()
      return true
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 404) {
        logger.warn("Notification job no longer exists; skipping", { job_id })
        return false
      }

      throw error
    }
  }

  private async dead_letter(job_id: string, reason: string) {
    await this.run_for_existing_job(job_id, async () => {
      await this.dead_letter_logs_service.move_to_dead_letter_log(
        job_id,
        reason
      )
      await this.notification_job_service.update_status(job_id, "dead")
    })
  }
}
