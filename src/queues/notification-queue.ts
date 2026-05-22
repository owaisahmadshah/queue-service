import { Queue, type JobsOptions, type QueueOptions } from "bullmq"
import { inject, injectable } from "tsyringe"
import { Redis } from "ioredis"

import { QUEUE_NAMES } from "./queue-names.js"
import type { NotificationJobResponse } from "../types/notification-job-type.js"

@injectable()
export class NotificationQueue {
  private email_queue: Queue
  private webhook_queue: Queue
  constructor(
    @inject("RedisClient")
    private redis_connection: Redis
  ) {
    this.email_queue = new Queue(QUEUE_NAMES.EMAIL, {
      connection: this.redis_connection,
    })
    this.webhook_queue = new Queue(QUEUE_NAMES.WEBHOOK, {
      connection: this.redis_connection,
    })
  }

  async add_email_job(
    data: Partial<NotificationJobResponse>,
    opts: JobsOptions = {
      attempts: 3,
      backoff: {
        type: "exponential",
        delay: 60000, // 1 minute
      },
    }
  ) {
    return await this.email_queue.add(QUEUE_NAMES.EMAIL, data, opts)
  }

  async remove_email_job(id: string) {
    const job = await this.email_queue.getJob(id)

    if (!job) {
      return
    }

    const is_active = await job.isActive()

    if (is_active) {
      throw new Error("Cannot delete a job that is currently processing")
    }

    await job.remove()
  }

  async add_webhook_job(
    data: Partial<NotificationJobResponse>,
    opts: JobsOptions = {
      attempts: 3,
      backoff: {
        type: "exponential",
        delay: 60000,
      },
    }
  ) {
    return this.webhook_queue.add(QUEUE_NAMES.WEBHOOK, data, opts)
  }

  async remove_webhook_job(id: string) {
    const job = await this.webhook_queue.getJob(id)

    if (!job) {
      return
    }

    const is_active = await job.isActive()

    if (is_active) {
      throw new Error("Cannot delete a job that is currently processing")
    }

    await job.remove()
  }

  instances() {
    return [this.email_queue, this.webhook_queue]
  }
}
