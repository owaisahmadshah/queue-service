import { container } from "tsyringe"

import { ApiKeyRepository } from "../repositories/api-key-repository.js"
import { ApiKeyService } from "../services/api-key-service.js"
import { ApiKeyController } from "../controllers/api-key-controller.js"
import { ApiKeyRouter } from "../routes/api-key-route.js"

container.registerSingleton(ApiKeyRepository)
container.registerSingleton(ApiKeyService)
container.registerSingleton(ApiKeyController)
container.registerSingleton(ApiKeyRouter)
