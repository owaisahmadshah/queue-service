process.env.SERVICE_NAME ??= "worker"

import http from "node:http"
import "reflect-metadata"
import "../containers/index.js"
import { container } from "tsyringe"

import { env } from "../config/env.js"
import { GracefulShutDown } from "../services/graceful-shutdown-service.js"
import { redis_connection } from "../config/redis.js"
import { pool } from "../db/pool.js"
import logger from "../utils/logger.js"
import { EmailWorker } from "../workers/email-worker.js"
import { WebhookWorker } from "../workers/webhook-worker.js"
import { NotificationQueue } from "../queues/notification-queue.js"
import { metrics_register, queue_depth } from "../utils/metrics.js"

const shutdown = new GracefulShutDown()

const notification_queue = container.resolve(NotificationQueue)
const [email_queue, webhook_queue] = notification_queue.instances()

const email_worker = container.resolve(EmailWorker)
const webhook_worker = container.resolve(WebhookWorker)

async function update_queue_depth() {
  if (!email_queue || !webhook_queue) return

  const queues = [
    { channel: "email", queue: email_queue },
    { channel: "webhook", queue: webhook_queue },
  ] as const

  for (const { channel, queue } of queues) {
    const counts = await queue.getJobCounts(
      "waiting",
      "active",
      "delayed",
      "failed"
    )
    for (const [state, count] of Object.entries(counts)) {
      queue_depth.set({ channel, state }, count)
    }
  }
}

const metrics_server = http.createServer(async (req, res) => {
  if (req.url === "/metrics" && req.method === "GET") {
    try {
      await update_queue_depth()
      res.writeHead(200, { "Content-Type": metrics_register.contentType })
      res.end(await metrics_register.metrics())
    } catch (error) {
      logger.error("Failed to collect metrics", { error })
      res.writeHead(500)
      res.end("Failed to collect metrics")
    }
    return
  }

  res.writeHead(404)
  res.end("Not Found")
})

metrics_server.listen(env.METRICS_PORT, () => {
  logger.info("Worker metrics server started", { port: env.METRICS_PORT })
})

shutdown.register_server(metrics_server)
shutdown.register_worker(email_worker.instance)
shutdown.register_worker(webhook_worker.instance)
notification_queue.instances().forEach((q) => shutdown.register_queue(q))
shutdown.listen(pool, redis_connection)

logger.info("Worker is running")
