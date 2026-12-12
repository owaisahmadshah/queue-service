import type { Server } from "node:http"
import type { Queue, Worker } from "bullmq"
import { Redis } from "ioredis"
import type { Pool } from "pg"

import type { OutboxRelay } from "../workers/outbox-relay.js"
import logger from "../utils/logger.js"

const FORCE_EXIT_MS = 25_000

export class GracefulShutDown {
  private is_shutting_down = false
  private servers: Server[] = []
  private workers: Worker[] = []
  private queues: Queue[] = []
  private relays: OutboxRelay[] = []

  register_server(server: Server) {
    this.servers.push(server)
  }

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

      // Don't hang forever if something refuses to close
      setTimeout(() => {
        logger.error("Shutdown timed out, forcing exit")
        process.exit(1)
      }, FORCE_EXIT_MS).unref()

      try {
        await Promise.all(this.servers.map((s) => this.close_server(s)))
        await Promise.all(this.relays.map((r) => r.stop()))
        await Promise.all(this.workers.map((w) => w.close()))
        await Promise.all(this.queues.map((q) => q.close()))
        await pool.end()
        await redis.quit()

        logger.info("Shutdown complete")
        process.exit(0)
      } catch (error) {
        logger.error("Error during shutdown:", error)
        process.exit(1)
      }
    }

    process.on("SIGTERM", () => void shutdown("SIGTERM"))
    process.on("SIGINT", () => void shutdown("SIGINT"))
  }

  private close_server(server: Server) {
    return new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }
}
