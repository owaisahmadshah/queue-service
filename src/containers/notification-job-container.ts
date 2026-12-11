import { container } from "tsyringe"

import { NotificationJobRepository } from "../repositories/notification-job-repository.js"
import { NotificationJobService } from "../services/notification-job-service.js"
import { NotificationJobController } from "../controllers/notification-job-controller.js"
import { NotificationJobRouter } from "../routes/notification-job-route.js"
import { OutboxRepository } from "../repositories/outbox-jobs-repository.js"

container.registerSingleton(NotificationJobRepository)
container.registerSingleton(NotificationJobService)
container.registerSingleton(NotificationJobController)
container.registerSingleton(NotificationJobRouter)
container.registerSingleton(OutboxRepository)
