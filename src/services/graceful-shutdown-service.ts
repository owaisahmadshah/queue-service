import type { Queue, Worker } from "bullmq"
import { Redis } from "ioredis"
import type { Pool } from "pg"

import type { OutboxRelay } from "../workers/outbox-relay.js"
import logger from "../utils/logger.js"

export class GracefulShutDown {
  private is_shutting_down: boolean = false
  private workers: Worker[] = []
  private queues: Queue[] = []
  private relays: OutboxRelay[] = []

  register_worker(worker: Worker) {
    this.workers.push(worker)
  }

  register_queue(queue: Queue) {
    this.queues.push(queue)
  }

  register_relay(relay: OutboxRelay) {
    this.relays.push(relay)
  }

  listen(pool: Pool, redis: Redis) {
    const shutdown = async (signal: string) => {
      if (this.is_shutting_down) return
      this.is_shutting_down = true

      logger.info(`${signal} received, shutting down...`)

      await Promise.all(this.relays.map((r) => r.stop()))
      await Promise.all(this.workers.map((w) => w.close()))
      await Promise.all(this.queues.map((q) => q.close()))
      await pool.end()
      await redis.quit()

      logger.info("Shutdown complete")
      process.exit(0)
    }

    process.on("SIGTERM", () => shutdown("SIGTERM"))
    process.on("SIGINT", () => shutdown("SIGINT"))
  }
}
