import { inject, injectable } from "tsyringe"
import { Job, UnrecoverableError, Worker } from "bullmq"
import { Redis } from "ioredis"

import { NotificationJobService } from "../services/notification-job-service.js"
import { DeliveryLogsService } from "../services/delivery-logs-service.js"
import { WebhookService } from "../services/webhook-service.js"
import { QUEUE_NAMES } from "../queues/queue-names.js"
import { PermanentWebhookError } from "../utils/permanent-webhook-error.js"
import { ApiError } from "../utils/api-error.js"
import logger from "../utils/logger.js"

@injectable()
export class WebhookWorker {
  private worker: Worker

  constructor(
    @inject(NotificationJobService)
    private notification_job_service: NotificationJobService,
    @inject(DeliveryLogsService)
    private delivery_logs_service: DeliveryLogsService,
    @inject(WebhookService)
    private webhook_service: WebhookService,
    @inject("RedisClient")
    private redis_connection: Redis
  ) {
    this.worker = new Worker(
      QUEUE_NAMES.WEBHOOK,
      async (job: Job) => {
        const job_id = job.data.id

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
          }))
        ) {
          return
        }

        const start_time = Date.now()

        try {
          await this.webhook_service.send_webhook(job.data.payload)

          if (
            !(await this.run_for_existing_job(job_id, () =>
              this.notification_job_service.update_status(job_id, "completed")
            ))
          ) {
            return
          }

          await this.delivery_logs_service.create_log({
            job_id,
            attempt: job.attemptsMade + 1,
            status: "completed",
            duration_ms: Date.now() - start_time,
            attempted_at: new Date(),
          })
        } catch (error) {
          const is_permanent = error instanceof PermanentWebhookError

          if (
            !(await this.run_for_existing_job(job_id, () =>
              this.notification_job_service.update_status(job_id, "failed")
            ))
          ) {
            return
          }

          await this.delivery_logs_service.create_log({
            job_id,
            attempt: job.attemptsMade + 1,
            status: "failed",
            error: error instanceof Error ? error.message : "Unknown error",
            duration_ms: Date.now() - start_time,
            attempted_at: new Date(),
          })

          if (is_permanent) {
            throw new UnrecoverableError(
              error instanceof Error
                ? error.message
                : "Permanent webhook failure"
            )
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

  private async run_for_existing_job(
    job_id: string,
    operation: () => Promise<unknown>
  ): Promise<boolean> {
    try {
      await operation()
      return true
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 404) {
        logger.warn(`Notification job ${job_id} no longer exists; skipping`)
        return false
      }

      throw error
    }
  }
}
