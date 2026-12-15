import { Router } from "express"
import { inject, injectable } from "tsyringe"

import { EmailProviderController } from "../controllers/email-provider-controller.js"
import { AuthMiddleware } from "../middlewares/auth_middleware.js"
import { RateLimiterMiddleware } from "../middlewares/rate-limiter-middleware.js"
import { validate_request } from "../middlewares/validate-request.js"
import {
  create_email_provider_request_schema,
  delete_email_provider_request_schema,
  set_default_email_provider_request_schema,
} from "../types/email-provider-type.js"

@injectable()
export class EmailProviderRouter {
  public router: Router

  constructor(
    @inject(EmailProviderController)
    private email_provider_controller: EmailProviderController,
    @inject(AuthMiddleware)
    private auth_middleware: AuthMiddleware,
    @inject(RateLimiterMiddleware)
    private rate_limiter_middleware: RateLimiterMiddleware
  ) {
    this.router = Router()
    this.initialize_routes()
  }

  private initialize_routes() {
    this.router.post(
      "/",
      this.auth_middleware.handle,
      this.rate_limiter_middleware.rate_limiter,
      validate_request(create_email_provider_request_schema),
      this.email_provider_controller.create
    )

    this.router.get(
      "/",
      this.auth_middleware.handle,
      this.rate_limiter_middleware.rate_limiter,
      this.email_provider_controller.list
    )

    this.router.patch(
      "/:id/default",
      this.auth_middleware.handle,
      this.rate_limiter_middleware.rate_limiter,
      validate_request(set_default_email_provider_request_schema),
      this.email_provider_controller.set_default
    )

    this.router.delete(
      "/:id",
      this.auth_middleware.handle,
      this.rate_limiter_middleware.rate_limiter,
      validate_request(delete_email_provider_request_schema),
      this.email_provider_controller.delete
    )
  }
}
