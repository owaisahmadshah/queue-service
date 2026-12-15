import { container } from "tsyringe"

import { EmailProviderRepository } from "../repositories/email-provider-repository.js"
import { EmailProviderService } from "../services/email-provider-service.js"
import { EmailProviderController } from "../controllers/email-provider-controller.js"
import { EmailProviderRouter } from "../routes/email-provider-route.js"
import type { EmailProviderType } from "../types/email-provider-type.js"
import type { EmailProviderPort } from "../ports/notification-channel.port.js"
import { ResendAdapter } from "../adapters/email/resend.adapter.js"

container.registerSingleton(EmailProviderRepository)
container.registerSingleton(EmailProviderService)
container.registerSingleton(EmailProviderController)
container.registerSingleton(EmailProviderRouter)

const adapters = new Map<EmailProviderType, EmailProviderPort>([
  ["resend", container.resolve(ResendAdapter)],
])

container.register("EmailAdapters", { useValue: adapters })
