process.env.SERVICE_NAME ??= "api"

import "reflect-metadata"
import { container } from "tsyringe"

import { app } from "../app.js"
import { env } from "../config/env.js"
import { redis_connection } from "../config/redis.js"
import { pool } from "../db/pool.js"
import { NotificationQueue } from "../queues/notification-queue.js"
import { GracefulShutDown } from "../services/graceful-shutdown-service.js"
import logger from "../utils/logger.js"

const server = app.listen(env.PORT, () => {
  logger.info("Server started", { port: env.PORT })
})

const shutdown = new GracefulShutDown()

shutdown.register_server(server)
container
  .resolve(NotificationQueue)
  .instances()
  .forEach((q) => shutdown.register_queue(q))
shutdown.listen(pool, redis_connection)
