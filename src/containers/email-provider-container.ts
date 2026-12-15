import { container } from "tsyringe"

import { EmailProviderRepository } from "../repositories/email-provider-repository.js"
import { EmailProviderService } from "../services/email-provider-service.js"
import { EmailProviderController } from "../controllers/email-provider-controller.js"
import { EmailProviderRouter } from "../routes/email-provider-route.js"

container.registerSingleton(EmailProviderRepository)
container.registerSingleton(EmailProviderService)
container.registerSingleton(EmailProviderController)
container.registerSingleton(EmailProviderRouter)
