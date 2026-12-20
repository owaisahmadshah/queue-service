import { inject, injectable } from "tsyringe"
import type { JobsOptions } from "bullmq"

import { with_transaction } from "../db/pool.js"
import {
  OutboxRepository,
  type ClaimedOutboxJob,
} from "../repositories/outbox-jobs-repository.js"
import { NotificationQueue } from "../queues/notification-queue.js"
import logger from "../utils/logger.js"

@injectable()
export class OutboxRelay {
  private timer: NodeJS.Timeout | null = null
  private cleanup_timer: NodeJS.Timeout | null = null
  private is_polling = false
  private is_stopped = false
  private readonly batch_size = 50
  private readonly poll_interval_ms = 500
  private readonly cleanup_interval_ms = 60 * 60 * 1000 // 1 hour
  private readonly retention_hours = 24

  constructor(
    @inject(OutboxRepository)
    private outbox_repository: OutboxRepository,
    @inject(NotificationQueue)
    private notification_queue: NotificationQueue
  ) {}

  start() {
    this.is_stopped = false
    this.schedule_next(0)
    this.cleanup_timer = setInterval(() => {
      void this.cleanup()
    }, this.cleanup_interval_ms)
    this.cleanup_timer.unref()
    logger.info("OutboxRelay started")
  }

  async stop(): Promise<void> {
    this.is_stopped = true
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    if (this.cleanup_timer) {
      clearInterval(this.cleanup_timer)
      this.cleanup_timer = null
    }
    while (this.is_polling) {
      await new Promise((resolve) => setTimeout(resolve, 25))
    }
    logger.info("OutboxRelay stopped")
  }

  private schedule_next(delay_ms: number) {
    if (this.is_stopped) return
    this.timer = setTimeout(() => void this.poll(), delay_ms)
  }

  async poll(): Promise<number> {
    if (this.is_polling || this.is_stopped) return 0
    this.is_polling = true

    try {
      const processed_count = await with_transaction(async (tx) => {
        const claimed = await this.outbox_repository.claim_pending(
          this.batch_size,
          tx
        )

        if (claimed.length === 0) return 0

        await Promise.all(claimed.map((job) => this.dispatch_job(job)))

        await this.outbox_repository.mark_processed(
          claimed.map((j) => j.outbox_id),
          tx
        )

        return claimed.length
      })

      this.schedule_next(
        processed_count === this.batch_size ? 0 : this.poll_interval_ms
      )
      return processed_count
    } catch (error) {
      logger.error("OutboxRelay poll failed:", error)
      this.schedule_next(this.poll_interval_ms)
      return 0
    } finally {
      this.is_polling = false
    }
  }

  async cleanup(): Promise<void> {
    try {
      const deleted = await this.outbox_repository.delete_processed_older_than(
        this.retention_hours
      )
      if (deleted > 0) {
        logger.info(`OutboxRelay cleaned up ${deleted} processed outbox rows`)
      }
    } catch (error) {
      logger.error("OutboxRelay cleanup failed:", error)
    }
  }

  private async dispatch_job(job: ClaimedOutboxJob) {
    const job_logger = logger.child({
      job_id: job.id,
      outbox_id: job.outbox_id,
      channel: job.channel,
    })

    const delay = job.scheduled_at
      ? Math.max(0, new Date(job.scheduled_at).getTime() - Date.now())
      : 0

    const opts: JobsOptions = {
      attempts: job.max_attempts,
      backoff: { type: "exponential", delay: 60000 },
      jobId: job.id,
      priority: job.priority,
      ...(delay > 0 ? { delay } : {}),
    }

    const payload = {
      id: job.id,
      channel: job.channel,
      payload: job.payload,
      priority: job.priority,
    }

    if (job.channel === "email") {
      await this.notification_queue.add_email_job(payload, opts)
    } else if (job.channel === "webhook") {
      await this.notification_queue.add_webhook_job(payload, opts)
    }

    job_logger.info("Outbox job dispatched", { delay_ms: delay })
  }
}
