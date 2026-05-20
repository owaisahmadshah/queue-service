import { container } from "tsyringe"

import { TokenService } from "../services/token-service.js"
import { AuthMiddleware } from "../middlewares/auth_middleware.js"
import { CryptoService } from "../services/crypto-service.js"
import { EmailService } from "../services/email-service.js"
import { redis_connection } from "../config/redis.js"
import { RateLimiterMiddleware } from "../middlewares/rate_limiter-middleware.js"
import { ApiKeyMiddleware } from "../middlewares/api_key-middleware.js"

container.register("RedisClient", { useValue: redis_connection })
container.registerSingleton(CryptoService)
container.registerSingleton(TokenService)
container.registerSingleton(AuthMiddleware)
container.registerSingleton(EmailService)
container.registerSingleton(RateLimiterMiddleware)
container.registerSingleton(ApiKeyMiddleware)
