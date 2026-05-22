import { Router } from "express"
import { inject, injectable } from "tsyringe"

import { DeadLetterLogsController } from "../controllers/dead-letter-logs-controller.js"
import { AuthMiddleware } from "../middlewares/auth_middleware.js"
import { RateLimiterMiddleware } from "../middlewares/rate_limiter-middleware.js"
import { validate_request } from "../middlewares/validate-request.js"

import {
  dead_letter_logs_pag_request_schema,
  delete_dead_letter_log_by_id_request_schema,
  get_dead_log_by_id_request_schema,
  replay_log_request_schema,
} from "../types/dead-letter-logs-types.js"

@injectable()
export class DeadLetterLogsRouter {
  public router: Router

  constructor(
    @inject(DeadLetterLogsController)
    private dead_letter_logs_controller: DeadLetterLogsController,
    @inject(AuthMiddleware)
    private auth_middleware: AuthMiddleware,
    @inject(RateLimiterMiddleware)
    private rate_limiter_middleware: RateLimiterMiddleware
  ) {
    this.router = Router()
    this.initialize()
  }

  private initialize() {
    this.router.get(
      "/",
      this.auth_middleware.handle,
      this.rate_limiter_middleware.rate_limiter,
      validate_request(dead_letter_logs_pag_request_schema),
      this.dead_letter_logs_controller.get_all_logs
    )

    this.router.get(
      "/:id",
      this.auth_middleware.handle,
      this.rate_limiter_middleware.rate_limiter,
      validate_request(get_dead_log_by_id_request_schema),
      this.dead_letter_logs_controller.get_log_by_id
    )

    this.router.delete(
      "/:id",
      this.auth_middleware.handle,
      this.rate_limiter_middleware.rate_limiter,
      validate_request(delete_dead_letter_log_by_id_request_schema),
      this.dead_letter_logs_controller.delete_log_by_id
    )

    this.router.post(
      "/:id/replay",
      this.auth_middleware.handle,
      this.rate_limiter_middleware.rate_limiter,
      validate_request(replay_log_request_schema),
      this.dead_letter_logs_controller.replay_dead_letter
    )
  }
}
