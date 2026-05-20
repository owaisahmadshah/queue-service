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

@injectable()
export class UserRouter {
  public router: Router

  constructor(
    @inject(UserController) private user_controller: UserController,
    @inject(AuthMiddleware) private auth_middleware: AuthMiddleware
  ) {
    this.router = Router()
    this.initialize_routes()
  }

  private initialize_routes() {
    this.router.post(
      "/sign-up",
      validate_request(create_user_request_schema),
      this.user_controller.create
    )

    this.router.post(
      "/sign-in",
      validate_request(sign_in_user_request_schema),
      this.user_controller.sign_in
    )

    this.router.patch(
      "/update-password",
      validate_request(update_password_request_schema),
      this.user_controller.update_password
    )

    this.router.get(
      "/",
      this.auth_middleware.handle,
      this.user_controller.get_user
    )

    this.router.post(
      "/resend-verification-otp",
      validate_request(resend_verification_otp_request_schema),
      this.user_controller.resend_verification_otp
    )

    this.router.post(
      "/verify-otp",
      validate_request(verify_otp_request_schema),
      this.user_controller.verify_otp
    )

    this.router.post(
      "/forgot-password",
      validate_request(forgot_password_request_schema),
      this.user_controller.forgot_password
    )

    this.router.post(
      "/reset-password",
      validate_request(reset_password_request_schema),
      this.user_controller.reset_password
    )
  }
}
