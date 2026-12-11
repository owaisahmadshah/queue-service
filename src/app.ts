import express, { type Application } from "express"
import morgan from "morgan"
import cors from "cors"
import "reflect-metadata"
import cookie_parser from "cookie-parser"

import logger from "./utils/logger.js"

import "./containers/index.js"

const app: Application = express()

const morganFormat = ":method :url :status :response-time ms"

app.use(
  cors({
    origin: process.env.CORS_ORIGIN,
    credentials: true,
    optionsSuccessStatus: 200,
  })
)

app.use(express.json({ limit: "16kb" }))
app.use(express.urlencoded({ extended: true, limit: "16kb" }))
app.use(express.static("public"))
app.use(cookie_parser())

app.use(
  morgan(morganFormat, {
    stream: {
      write: (message: string) => {
        const logObject = {
          method: message.split(" ")[0],
          url: message.split(" ")[1],
          status: message.split(" ")[2],
          responseTime: message.split(" ")[3],
        }
        logger.info(JSON.stringify(logObject))
      },
    },
  })
)

import { container } from "tsyringe"

import { health_router } from "./routes/health-route.js"
import { UserRouter } from "./routes/user-route.js"
import { ApiKeyRouter } from "./routes/api-key-route.js"
import { NotificationJobRouter } from "./routes/notification-job-route.js"
import { EmailWorker } from "./workers/email-worker.js"
import { QueueEvents } from "./queues/events.js"
import { NotificationQueue } from "./queues/notification-queue.js"
import { DeliveryLogsRouter } from "./routes/delivery-logs-route.js"
import { DeadLetterLogsRouter } from "./routes/dead-letter-logs-route.js"
import { GracefulShutDown } from "./services/graceful-shutdown-service.js"
import { WebhookWorker } from "./workers/webhook-worker.js"
import { OutboxRelay } from "./workers/outbox-relay.js"
import { redis_connection } from "./config/redis.js"
import { pool } from "./db/pool.js"

const user_router = container.resolve(UserRouter)
const api_key_router = container.resolve(ApiKeyRouter)
const notification_job_router = container.resolve(NotificationJobRouter)
const delivery_logs_router = container.resolve(DeliveryLogsRouter)
const dead_letter_logs_router = container.resolve(DeadLetterLogsRouter)

const shutdown = new GracefulShutDown()

const notification_queue = container.resolve(NotificationQueue)
const email_worker = container.resolve(EmailWorker)
const webhook_worker = container.resolve(WebhookWorker)
const outbox_relay = container.resolve(OutboxRelay)
container.resolve(QueueEvents)

if (process.env.NODE_ENV !== "test") {
  outbox_relay.start()
}

shutdown.register_relay(outbox_relay)
shutdown.register_worker(email_worker.instance)
shutdown.register_worker(webhook_worker.instance)
notification_queue.instances().forEach((q) => shutdown.register_queue(q))
shutdown.listen(pool, redis_connection)

app.use("/api/v1/health", health_router)
app.use("/api/v1/user", user_router.router)
app.use("/api/v1/api-key", api_key_router.router)
app.use("/api/v1/notification-jobs", notification_job_router.router)
app.use("/api/v1/delivery-logs", delivery_logs_router.router)
app.use("/api/v1/dead-letter-logs", dead_letter_logs_router.router)

import { error_handler } from "./middlewares/error-handler-middleware.js"

app.use(error_handler)

export { app }
