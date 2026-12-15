import { inject, injectable } from "tsyringe"

import type {
  CreateUser,
  ForgotPassword,
  ResendVerificationOtp,
  ResetPassword,
  SignInUser,
  UpdatePassword,
  VerifyOtp,
} from "../types/user-type.js"

import { UserRepository } from "../repositories/user-repository.js"
import { ApiError } from "../utils/api-error.js"
import { TokenService } from "./token-service.js"
import { CryptoService } from "./crypto-service.js"
import { RedisService } from "./redis-service.js"
import { EmailService } from "./email-service.js"
import {
  password_reset_otp_template,
  verification_otp_template,
  welcome_email_template,
} from "../utils/email-templates.js"

@injectable()
export class UserService {
  constructor(
    @inject(UserRepository) private user_repository: UserRepository,
    @inject(TokenService) private token_service: TokenService,
    @inject(CryptoService) private crypto_service: CryptoService,
    @inject(RedisService) private redis_service: RedisService,
    @inject(EmailService) private email_service: EmailService
  ) {}

  async create_user(user_data: CreateUser) {
    const existing_user = await this.user_repository.find_by_email(
      user_data.email
    )

    if (existing_user) {
      throw new ApiError(409, "User with this email already exists")
    }

    const hashed_password = await this.crypto_service.hash_password(
      user_data.password
    )

    const created_user = await this.user_repository.create(
      user_data.email,
      hashed_password
    )

    const otp = this.crypto_service.gen_numeric_otp()

    await this.redis_service.set_otp(created_user.email, otp)

    const welcome_email = welcome_email_template(created_user.email)
    const verification_email = verification_otp_template(otp)

    await Promise.all([
      this.email_service.send_email(
        created_user.email,
        welcome_email.subject,
        welcome_email.html
      ),
      this.email_service.send_email(
        created_user.email,
        verification_email.subject,
        verification_email.html
      ),
    ])

    return created_user
  }

  async sign_in(user_data: SignInUser) {
    const user = await this.user_repository.find_by_email(user_data.email)

    if (!user) {
      throw new ApiError(404, "User not found")
    }

    if (!user.is_verified) {
      const otp = this.crypto_service.gen_numeric_otp()

      await this.redis_service.set_otp(user.email, otp)

      const verification_email = verification_otp_template(otp)

      await this.email_service.send_email(
        user.email,
        verification_email.subject,
        verification_email.html
      )

      throw new ApiError(403, "Account is not verified")
    }

    if (
      !(await this.crypto_service.compare_passwords(
        user_data.password,
        user.password
      ))
    ) {
      throw new ApiError(400, "Incorrect password")
    }

    const { access_token, refresh_token } =
      await this.gen_refresh_access_tokens(user.id, user.email)

    return { user, access_token, refresh_token }
  }

  async update_password(data: UpdatePassword) {
    const user = await this.user_repository.find_by_id(data.id!)

    if (!user) {
      throw new ApiError(404, "User not found")
    }

    if (
      !(await this.crypto_service.compare_passwords(
        data.old_password,
        user.password
      ))
    ) {
      throw new ApiError(400, "Incorrect password")
    }

    const hashed_password = await this.crypto_service.hash_password(
      data.new_password
    )

    const updated_user = await this.user_repository.update_password(
      user.id,
      hashed_password
    )

    return updated_user
  }

  async verify_otp({ email, input_otp }: VerifyOtp) {
    const user = await this.user_repository.find_by_email(email)

    if (!user) {
      throw new ApiError(404, "User not found")
    }

    const is_valid = await this.redis_service.verify_otp(email, input_otp)

    if (!is_valid) {
      throw new ApiError(400, "Invalid or expired OTP")
    }

    await this.user_repository.update_verification_status(user.id, true)

    return { message: "Account verified successfully" }
  }

  async resend_verification_otp({ email }: ResendVerificationOtp) {
    const user = await this.user_repository.find_by_email(email)

    if (!user) {
      throw new ApiError(404, "User not found")
    }

    const otp = this.crypto_service.gen_numeric_otp()
    await this.redis_service.set_otp(user.email, otp)

    const verification_email = verification_otp_template(otp)

    await this.email_service.send_email(
      user.email,
      verification_email.subject,
      verification_email.html
    )

    return { message: "Verification OTP resent successfully" }
  }

  async forgot_password({ email }: ForgotPassword) {
    const user = await this.user_repository.find_by_email(email)

    if (!user) {
      throw new ApiError(404, "User not found")
    }

    const otp = this.crypto_service.gen_numeric_otp()
    await this.redis_service.set_otp(user.email, otp)

    const reset_email = password_reset_otp_template(otp)

    await this.email_service.send_email(
      user.email,
      reset_email.subject,
      reset_email.html
    )

    return { message: "Password reset OTP sent successfully" }
  }

  async reset_password({ email, input_otp, new_password }: ResetPassword) {
    const user = await this.user_repository.find_by_email(email)

    if (!user) {
      throw new ApiError(404, "User not found")
    }

    const is_valid = await this.redis_service.verify_otp(email, input_otp)

    if (!is_valid) {
      throw new ApiError(400, "Invalid or expired OTP")
    }

    const hashed_password =
      await this.crypto_service.hash_password(new_password)

    const updated_user = await this.user_repository.update_password(
      user.id,
      hashed_password
    )

    return updated_user
  }

  async get_user(id: string) {
    const user = await this.user_repository.find_by_id(id)

    if (!user) {
      throw new ApiError(404, "User not found")
    }

    return user
  }

  private async gen_refresh_access_tokens(id: string, email: string) {
    const refresh_token = this.token_service.gen_refresh_token(id, email)

    const access_token = this.token_service.gen_access_token(id, email)

    await this.user_repository.update_refresh_token(id, refresh_token)

    return { refresh_token, access_token }
  }

  async delete_account(user_id: string) {
    await this.user_repository.delete_user(user_id)
  }
}
