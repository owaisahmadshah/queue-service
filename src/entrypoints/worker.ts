process.env.SERVICE_NAME ??= "worker"

import "reflect-metadata"
import "../containers/index.js"
import { container } from "tsyringe"

import { GracefulShutDown } from "../services/graceful-shutdown-service.js"
import { redis_connection } from "../config/redis.js"
import { pool } from "../db/pool.js"
import logger from "../utils/logger.js"
import { EmailWorker } from "../workers/email-worker.js"
import { WebhookWorker } from "../workers/webhook-worker.js"

const shutdown = new GracefulShutDown()

const email_worker = container.resolve(EmailWorker)
const webhook_worker = container.resolve(WebhookWorker)

shutdown.register_worker(email_worker.instance)
shutdown.register_worker(webhook_worker.instance)
shutdown.listen(pool, redis_connection)

logger.info("Worker is running")
