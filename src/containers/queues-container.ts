import { container } from "tsyringe"

import { NotificationQueue } from "../queues/notification-queue.js"
import { QueueEvents } from "../queues/events.js"
import { EmailWorker } from "../workers/email-worker.js"
import { WebhookWorker } from "../workers/webhook-worker.js"
import { OutboxRelay } from "../workers/outbox-relay.js"

container.registerSingleton(NotificationQueue)
container.registerSingleton(EmailWorker)
container.registerSingleton(WebhookWorker)
container.registerSingleton(QueueEvents)
container.registerSingleton(OutboxRelay)
