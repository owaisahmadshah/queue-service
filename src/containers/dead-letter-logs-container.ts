import { container } from "tsyringe"

import { DeadLetterLogsRepository } from "../repositories/dead-letter-logs-repository.js"
import { DeadLetterLogsService } from "../services/dead-letter-logs-services.js"
import { DeadLetterLogsController } from "../controllers/dead-letter-logs-controller.js"

container.registerSingleton(DeadLetterLogsRepository)
container.registerSingleton(DeadLetterLogsService)
container.registerSingleton(DeadLetterLogsController)
container.registerSingleton(DeadLetterLogsRepository)
