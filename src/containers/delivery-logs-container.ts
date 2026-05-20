import { container } from "tsyringe"

import { DeliveryLogsRepository } from "../repositories/delivery-logs-repository.js"
import { DeliveryLogsService } from "../services/delivery-logs-service.js"
import { DeliveryLogsController } from "../controllers/delivery-logs-controller.js"
import { DeliveryLogsRouter } from "../routes/delivery-logs-route.js"

container.registerSingleton(DeliveryLogsRepository)
container.registerSingleton(DeliveryLogsService)
container.registerSingleton(DeliveryLogsController)
container.registerSingleton(DeliveryLogsRouter)
