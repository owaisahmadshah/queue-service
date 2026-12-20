process.env.SERVICE_NAME ??= "relay"

import "reflect-metadata"
import "../containers/index.js"
import { container } from "tsyringe"

import { GracefulShutDown } from "../services/graceful-shutdown-service.js"
import { NotificationQueue } from "../queues/notification-queue.js"
import { redis_connection } from "../config/redis.js"
import { pool } from "../db/pool.js"
import { OutboxRelay } from "../workers/outbox-relay.js"

const shutdown = new GracefulShutDown()

const notification_queue = container.resolve(NotificationQueue)
const outbox_relay = container.resolve(OutboxRelay)

notification_queue.instances().forEach((q) => shutdown.register_queue(q))
shutdown.register_relay(outbox_relay)
shutdown.listen(pool, redis_connection)

outbox_relay.start()
