import { Router } from "express"
import { inject, injectable } from "tsyringe"

import { DeliveryLogsController } from "../controllers/delivery-logs-controller.js"
import { AuthMiddleware } from "../middlewares/auth_middleware.js"
import { RateLimiterMiddleware } from "../middlewares/rate-limiter-middleware.js"
import { validate_request } from "../middlewares/validate-request.js"
import { delivery_log_pagination_request_schema } from "../types/delivery-logs-type.js"

@injectable()
export class DeliveryLogsRouter {
  public router: Router

  constructor(
    @inject(DeliveryLogsController)
    private delivery_log_controller: DeliveryLogsController,
    @inject(AuthMiddleware)
    private auth_middleware: AuthMiddleware,
    @inject(RateLimiterMiddleware)
    private rate_limiter_middleware: RateLimiterMiddleware
  ) {
    this.router = Router()
    this.initialize_routes()
  }

  private initialize_routes() {
    this.router.get(
      "/job/:job_id/logs",
      this.auth_middleware.handle,
      this.rate_limiter_middleware.rate_limiter,
      validate_request(delivery_log_pagination_request_schema),
      this.delivery_log_controller.get_logs_by_job_id
    )

    this.router.get(
      "/:id",
      this.auth_middleware.handle,
      this.rate_limiter_middleware.rate_limiter,
      this.delivery_log_controller.get_logs_by_id
    )
  }
}
