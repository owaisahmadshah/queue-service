import { container } from "tsyringe"

import { DeliveryLogsRepository } from "../repositories/delivery-logs-repository.js"
import { DeliveryLogsService } from "../services/delivery-logs-service.js"

container.registerSingleton(DeliveryLogsRepository)
container.registerSingleton(DeliveryLogsService)
