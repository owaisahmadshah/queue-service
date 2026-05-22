import { Job, Worker } from "bullmq"
import { inject, injectable } from "tsyringe"
import { Redis } from "ioredis"

import { NotificationJobService } from "../services/notification-job-service.js"
import { QUEUE_NAMES } from "../queues/queue-names.js"
import { DeliveryLogsService } from "../services/delivery-logs-service.js"
import { EmailService } from "../services/email-service.js"

@injectable()
export class EmailWorker {
  private worker: Worker

  constructor(
    @inject(NotificationJobService)
    private notification_job_service: NotificationJobService,
    @inject(DeliveryLogsService)
    private delivery_logs_service: DeliveryLogsService,
    @inject(EmailService)
    private email_service: EmailService,
    @inject("RedisClient")
    private redis_connection: Redis
  ) {
    this.worker = new Worker(
      QUEUE_NAMES.EMAIL,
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

        await this.notification_job_service.update_status(job_id, "processing")
        await this.notification_job_service.increment_attempts(job_id)

        const start_time = Date.now()

        try {
          await this.email_service.send_email(
            job.data.payload.to,
            job.data.payload.subject,
            job.data.payload.html,
            job.data.payload.from
          )

          await this.notification_job_service.update_status(job_id, "completed")
          await this.delivery_logs_service.create_log({
            job_id,
            attempt: job.attemptsMade + 1,
            status: "completed",
            duration_ms: Date.now() - start_time,
            attempted_at: new Date(),
          })
        } catch (error) {
          this.notification_job_service.update_status(job_id, "failed")
          await this.delivery_logs_service.create_log({
            job_id,
            attempt: job.attemptsMade + 1,
            status: "failed",
            error: error instanceof Error ? error.message : "Unknown error",
            duration_ms: Date.now() - start_time,
            attempted_at: new Date(),
          })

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
}
