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
import { NotificationJobService } from "./notification_job-service.js"

@injectable()
export class UserService {
  constructor(
    @inject(UserRepository) private user_repository: UserRepository,
    @inject(TokenService) private token_service: TokenService,
    @inject(CryptoService) private crypto_service: CryptoService,
    @inject(RedisService) private redis_service: RedisService,
    @inject(NotificationJobService)
    private notification_job_service: NotificationJobService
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

    this.notification_job_service.create({
      idempotency_key: `welcome-email:${created_user.email}:${Date.now()}`,
      channel: "email",
      user_id: created_user.id,
      priority: 100,
      max_attempts: 5,
      payload: {
        to: created_user.email,
        subject: "Welcome to Our Service",
        html: `<p>Hello ${created_user.email}, welcome to our service!</p>`,
      },
    })

    this.notification_job_service.create({
      idempotency_key: `otp-generation:${created_user.email}:${Date.now()}`,
      channel: "email",
      user_id: created_user.id,
      priority: 100,
      max_attempts: 5,
      payload: {
        to: created_user.email,
        subject: "Your Verification Code",
        html: `<h1>Verify Your Account</h1><p>Your one-time code is <strong>${otp}</strong>. It will expire in 5 minutes.</p>`,
      },
    })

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

      await this.notification_job_service.create({
        idempotency_key: `otp-generation:${user.email}:${Date.now()}`,
        channel: "email",
        user_id: user.id,
        priority: 100,
        max_attempts: 5,
        payload: {
          to: user.email,
          subject: "Your Verification Code",
          html: `<h1>Verify Your Account</h1><p>Your one-time code is <strong>${otp}</strong>. It will expire in 5 minutes.</p>`,
        },
      })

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

    await this.notification_job_service.create({
      idempotency_key: `otp-generation:${user.email}:${Date.now()}`,
      channel: "email",
      user_id: user.id,
      priority: 100,
      max_attempts: 5,
      payload: {
        to: user.email,
        subject: "Your Verification Code",
        html: `<h1>Verify Your Account</h1><p>Your one-time code is <strong>${otp}</strong>. It will expire in 5 minutes.</p>`,
      },
    })

    return { message: "Verification OTP resent successfully" }
  }

  async forgot_password({ email }: ForgotPassword) {
    const user = await this.user_repository.find_by_email(email)

    if (!user) {
      throw new ApiError(404, "User not found")
    }

    const otp = this.crypto_service.gen_numeric_otp()
    await this.redis_service.set_otp(user.email, otp)

    await this.notification_job_service.create({
      idempotency_key: `password-reset-otp:${user.email}:${Date.now()}`,
      channel: "email",
      user_id: user.id,
      priority: 100,
      max_attempts: 5,
      payload: {
        to: user.email,
        subject: "Your Password Reset Code",
        html: `<h1>Password Reset Request</h1><p>Your one-time code to reset your password is <strong>${otp}</strong>. It will expire in 5 minutes.</p>`,
      },
    })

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
