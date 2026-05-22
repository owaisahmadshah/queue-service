import { Router } from "express"
import { inject, injectable } from "tsyringe"

import { NotificationJobController } from "../controllers/notification-job-controller.js"
import { validate_request } from "../middlewares/validate-request.js"
import {
  create_notification_job_request_schema,
  get_notification_jobs_request_schema,
} from "../types/notification-job-type.js"
import { AuthMiddleware } from "../middlewares/auth_middleware.js"
import { RateLimiterMiddleware } from "../middlewares/rate-limiter-middleware.js"
import { ApiKeyMiddleware } from "../middlewares/api-key-middleware.js"

@injectable()
export class NotificationJobRouter {
  public router: Router

  constructor(
    @inject(NotificationJobController)
    private notification_job_controller: NotificationJobController,
    @inject(AuthMiddleware)
    private auth_middleware: AuthMiddleware,
    @inject(RateLimiterMiddleware)
    private rate_limiter_middleware: RateLimiterMiddleware,
    @inject(ApiKeyMiddleware)
    private api_key_middleware: ApiKeyMiddleware
  ) {
    this.router = Router()
    this.initialize()
  }

  private initialize() {
    this.router.post(
      "/notify",
      this.api_key_middleware.handle,
      this.rate_limiter_middleware.rate_limiter,
      validate_request(create_notification_job_request_schema),
      this.notification_job_controller.create
    )

    this.router.get(
      "/",
      this.auth_middleware.handle,
      this.rate_limiter_middleware.rate_limiter,
      validate_request(get_notification_jobs_request_schema),
      this.notification_job_controller.get_all_jobs
    )

    this.router.get(
      "/stats",
      this.auth_middleware.handle,
      this.rate_limiter_middleware.rate_limiter,
      this.notification_job_controller.get_stats
    )

    this.router.get(
      "/:id",
      this.auth_middleware.handle,
      this.rate_limiter_middleware.rate_limiter,
      this.notification_job_controller.get_job_by_id
    )

    this.router.delete(
      "/:id",
      this.auth_middleware.handle,
      this.rate_limiter_middleware.rate_limiter,
      this.notification_job_controller.delete_job
    )
  }
}
