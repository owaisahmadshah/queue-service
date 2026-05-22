import { container } from "tsyringe"

import { TokenService } from "../services/token-service.js"
import { AuthMiddleware } from "../middlewares/auth_middleware.js"
import { CryptoService } from "../services/crypto-service.js"
import { EmailService } from "../services/email-service.js"
import { redis_connection } from "../config/redis.js"
import { RateLimiterMiddleware } from "../middlewares/rate-limiter-middleware.js"
import { ApiKeyMiddleware } from "../middlewares/api-key-middleware.js"
import { WebhookService } from "../services/webhook-service.js"

container.register("RedisClient", { useValue: redis_connection })
container.registerSingleton(CryptoService)
container.registerSingleton(TokenService)
container.registerSingleton(AuthMiddleware)
container.registerSingleton(EmailService)
container.registerSingleton(RateLimiterMiddleware)
container.registerSingleton(ApiKeyMiddleware)
container.registerSingleton(WebhookService)
