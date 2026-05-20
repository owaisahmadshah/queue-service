import { container } from "tsyringe"

import { DeadLetterLogsRepository } from "../repositories/dead-letter-logs-repository.js"
import { DeadLetterLogsService } from "../services/dead-letter-logs-services.js"

container.registerSingleton(DeadLetterLogsRepository)
container.registerSingleton(DeadLetterLogsService)
