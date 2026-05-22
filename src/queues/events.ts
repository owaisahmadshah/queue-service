import { Job, QueueEvents as QE } from "bullmq"
import { inject, injectable } from "tsyringe"

import { redis_connection } from "../config/redis.js"
import { NotificationJobService } from "../services/notification-job-service.js"
import { QUEUE_NAMES } from "./queue-names.js"
import { DeadLetterLogsService } from "../services/dead-letter-logs-service.js"

@injectable()
export class QueueEvents {
  private email_queue_events: QE
  private webhook_queue_events: QE

  constructor(
    @inject(NotificationJobService)
    private notification_service: NotificationJobService,
    @inject(DeadLetterLogsService)
    private dead_letter_logs_service: DeadLetterLogsService
  ) {
    this.email_queue_events = new QE(QUEUE_NAMES.EMAIL, {
      connection: redis_connection,
    })

    this.webhook_queue_events = new QE(QUEUE_NAMES.WEBHOOK, {
      connection: redis_connection,
    })

    this.intialize_events()
  }

  private intialize_events() {
    this.email_queue_events.on("failed", async ({ jobId, failedReason }) => {
      const job = await Job.fromId(this.email_queue_events, jobId)

      if (job && job.attemptsMade >= (job.opts.attempts ?? 3)) {
        await this.dead_letter_logs_service.move_to_dead_letter_log(
          jobId,
          failedReason
        )
      } else {
        await this.notification_service.update_status(jobId, "failed")
      }
    })

    this.webhook_queue_events.on("failed", async ({ jobId, failedReason }) => {
      const job = await Job.fromId(this.webhook_queue_events, jobId)

      if (job && job.attemptsMade >= (job.opts.attempts ?? 3)) {
        await this.dead_letter_logs_service.move_to_dead_letter_log(
          jobId,
          failedReason
        )
      } else {
        await this.notification_service.update_status(jobId, "failed")
      }
    })
  }
}
