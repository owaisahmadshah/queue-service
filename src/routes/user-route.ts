import { Router } from "express"
import { inject, injectable } from "tsyringe"

import { validate_request } from "../middlewares/validate-request.js"
import { UserController } from "../controllers/user-controller.js"
import { AuthMiddleware } from "../middlewares/auth_middleware.js"

import {
  create_user_request_schema,
  forgot_password_request_schema,
  resend_verification_otp_request_schema,
  reset_password_request_schema,
  sign_in_user_request_schema,
  update_password_request_schema,
  verify_otp_request_schema,
} from "../types/user-type.js"
import { RateLimiterMiddleware } from "../middlewares/rate_limiter-middleware.js"

@injectable()
export class UserRouter {
  public router: Router

  constructor(
    @inject(UserController) private user_controller: UserController,
    @inject(AuthMiddleware) private auth_middleware: AuthMiddleware,
    @inject(RateLimiterMiddleware)
    private rate_limiter_middleware: RateLimiterMiddleware
  ) {
    this.router = Router()
    this.initialize_routes()
  }

  private initialize_routes() {
    this.router.post(
      "/sign-up",
      this.rate_limiter_middleware.rate_limiter,
      validate_request(create_user_request_schema),
      this.user_controller.create
    )

    this.router.post(
      "/sign-in",
      this.rate_limiter_middleware.rate_limiter,
      validate_request(sign_in_user_request_schema),
      this.user_controller.sign_in
    )

    this.router.patch(
      "/update-password",
      this.auth_middleware.handle,
      this.rate_limiter_middleware.rate_limiter,
      validate_request(update_password_request_schema),
      this.user_controller.update_password
    )

    this.router.get(
      "/",
      this.auth_middleware.handle,
      this.rate_limiter_middleware.rate_limiter,
      this.user_controller.get_user
    )

    this.router.post(
      "/resend-verification-otp",
      this.rate_limiter_middleware.rate_limiter,
      validate_request(resend_verification_otp_request_schema),
      this.user_controller.resend_verification_otp
    )

    this.router.post(
      "/verify-otp",
      this.rate_limiter_middleware.rate_limiter,
      validate_request(verify_otp_request_schema),
      this.user_controller.verify_otp
    )

    this.router.post(
      "/forgot-password",
      this.rate_limiter_middleware.rate_limiter,
      validate_request(forgot_password_request_schema),
      this.user_controller.forgot_password
    )

    this.router.post(
      "/reset-password",
      this.rate_limiter_middleware.rate_limiter,
      validate_request(reset_password_request_schema),
      this.user_controller.reset_password
    )

    this.router.delete(
      "/sign-out",
      this.auth_middleware.handle,
      this.rate_limiter_middleware.rate_limiter,
      this.user_controller.sign_out
    )

    this.router.delete(
      "/",
      this.auth_middleware.handle,
      this.rate_limiter_middleware.rate_limiter,
      this.user_controller.delete_account
    )
  }
}
