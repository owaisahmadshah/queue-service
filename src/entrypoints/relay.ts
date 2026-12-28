process.env.SERVICE_NAME ??= "relay"

import "reflect-metadata"
import "../containers/index.js"
import { container } from "tsyringe"

import { GracefulShutDown } from "../services/graceful-shutdown-service.js"
import { NotificationQueue } from "../queues/notification-queue.js"
import { redis_connection } from "../config/redis.js"
import { pool } from "../db/pool.js"
import { OutboxRelay } from "../workers/outbox-relay.js"
import { RetentionService } from "../services/retention-service.js"

const shutdown = new GracefulShutDown()
const retention = new RetentionService()

const notification_queue = container.resolve(NotificationQueue)
const outbox_relay = container.resolve(OutboxRelay)

retention.start()

notification_queue.instances().forEach((q) => shutdown.register_queue(q))
shutdown.register_relay({
  stop: async () => {
    await Promise.all([outbox_relay.stop(), retention.stop()])
  },
})
shutdown.listen(pool, redis_connection)

outbox_relay.start()
