import { describe, it, expect, vi, beforeEach } from "vitest"

import {
  make_crypto_service,
  make_email_service,
  make_redis_service,
  make_token_service,
} from "../../__mocks__/services.js"

import { make_user_repository } from "../../__mocks__/repositories.js"
import { UserService } from "../../../services/user-service.js"
import { ApiError } from "../../../utils/api-error.js"

import type { UserRepository } from "../../../repositories/user-repository.js"
import type { TokenService } from "../../../services/token-service.js"
import type { CryptoService } from "../../../services/crypto-service.js"
import type { RedisService } from "../../../services/redis-service.js"
import type { EmailService } from "../../../services/email-service.js"
import type {
  ForgotPassword,
  ResendVerificationOtp,
  ResetPassword,
  UpdatePassword,
  VerifyOtp,
} from "../../../types/user-type.js"

const make_user: any = (
  overrides: Partial<ReturnType<typeof make_user>> = {}
): any => ({
  id: "user-uuid-123",
  email: "example@mail.com",
  password: "hash-password-123",
  refres_token: "hash-xyz",
  is_verified: true,
  created_at: new Date("2025-01-01T00:00:00Z"),
  ...overrides,
})

const make_create_user = (overrides: Record<string, any> = {}) => ({
  email: "example@mail.com",
  password: "hash-password-123",
  ...overrides,
})

const make_mocks = () => ({
  user_repository: make_user_repository(),
  token_service: make_token_service(),
  crypto_service: make_crypto_service(),
  redis_service: make_redis_service(),
  email_service: make_email_service(),
})

const make_service = (mocks: ReturnType<typeof make_mocks>) => {
  return new UserService(
    mocks.user_repository as UserRepository,
    mocks.token_service as TokenService,
    mocks.crypto_service as CryptoService,
    mocks.redis_service as RedisService,
    mocks.email_service as EmailService
  )
}

describe("UserService", () => {
  let mocks: ReturnType<typeof make_mocks>
  let service: UserService

  beforeEach(() => {
    mocks = make_mocks()
    service = make_service(mocks)
  })

  describe("create_user", () => {
    it("should return created user", async () => {
      const input = make_create_user({ password: "raw-password" })
      const created_user = make_user()

      vi.mocked(mocks.user_repository.find_by_email!).mockResolvedValue(null)
      vi.mocked(mocks.crypto_service.hash_password!).mockResolvedValue(
        "hash-password-123"
      )
      vi.mocked(mocks.crypto_service.gen_numeric_otp!).mockReturnValue("123456")
      vi.mocked(mocks.user_repository.create!).mockResolvedValue(created_user)
      vi.mocked(mocks.redis_service.set_otp!).mockResolvedValue({} as any)
      vi.mocked(mocks.email_service.send_email!).mockResolvedValue()

      const result = await service.create_user(input)

      expect(result).toBe(created_user)
    })

    it("should hash password and create user with hashed value", async () => {
      const input = make_create_user({ password: "raw-password" })
      const created_user = make_user()

      vi.mocked(mocks.user_repository.find_by_email!).mockResolvedValue(null)
      vi.mocked(mocks.crypto_service.hash_password!).mockResolvedValue(
        "hash-password-123"
      )
      vi.mocked(mocks.crypto_service.gen_numeric_otp!).mockReturnValue("123456")
      vi.mocked(mocks.user_repository.create!).mockResolvedValue(created_user)
      vi.mocked(mocks.redis_service.set_otp!).mockResolvedValue({} as any)
      vi.mocked(mocks.email_service.send_email!).mockResolvedValue()

      await service.create_user(input)

      expect(mocks.crypto_service.hash_password).toHaveBeenCalledWith(
        "raw-password"
      )
      expect(mocks.user_repository.create).toHaveBeenCalledWith(
        input.email,
        "hash-password-123"
      )
    })

    it("should generate OTP and store it in redis", async () => {
      const input = make_create_user({ password: "raw-password" })
      const created_user = make_user()

      vi.mocked(mocks.user_repository.find_by_email!).mockResolvedValue(null)
      vi.mocked(mocks.crypto_service.hash_password!).mockResolvedValue(
        "hash-password-123"
      )
      vi.mocked(mocks.crypto_service.gen_numeric_otp!).mockReturnValue("123456")
      vi.mocked(mocks.user_repository.create!).mockResolvedValue(created_user)
      vi.mocked(mocks.redis_service.set_otp!).mockResolvedValue({} as any)
      vi.mocked(mocks.email_service.send_email!).mockResolvedValue()

      await service.create_user(input)

      expect(mocks.crypto_service.gen_numeric_otp).toHaveBeenCalled()
      expect(mocks.redis_service.set_otp).toHaveBeenCalledWith(
        created_user.email,
        "123456"
      )
    })

    it("should throw 409 when user already exists", async () => {
      vi.mocked(mocks.user_repository.find_by_email!).mockResolvedValue(
        make_user()
      )

      await expect(
        service.create_user(make_create_user())
      ).rejects.toMatchObject({
        statusCode: 409,
      })

      expect(mocks.user_repository.create).not.toHaveBeenCalled()
    })

    it("should send welcome and verification emails after creation", async () => {
      const created_user = make_user()

      vi.mocked(mocks.user_repository.find_by_email!).mockResolvedValue(null)
      vi.mocked(mocks.crypto_service.hash_password!).mockResolvedValue(
        "hash-password-123"
      )
      vi.mocked(mocks.crypto_service.gen_numeric_otp!).mockReturnValue("123456")
      vi.mocked(mocks.user_repository.create!).mockResolvedValue(created_user)
      vi.mocked(mocks.redis_service.set_otp!).mockResolvedValue({} as any)
      vi.mocked(mocks.email_service.send_email!).mockResolvedValue()

      await service.create_user(make_create_user())

      expect(mocks.email_service.send_email).toHaveBeenCalledTimes(2)
      expect(mocks.email_service.send_email).toHaveBeenNthCalledWith(
        1,
        created_user.email,
        "Welcome to Queue Service",
        expect.any(String)
      )
      expect(mocks.email_service.send_email).toHaveBeenNthCalledWith(
        2,
        created_user.email,
        "Your Verification Code",
        expect.stringContaining("123456")
      )
    })
  })

  describe("sign_in", () => {
    it("should return user, refresh_token and access token when password is correct", async () => {
      const input = make_create_user({ password: "raw-password" })
      const created_user = make_user({ is_verified: true })
      const return_value = {
        user: created_user,
        access_token: "access-token",
        refresh_token: "refresh-token",
      }

      vi.mocked(mocks.user_repository.find_by_email!).mockResolvedValue(
        created_user
      )
      vi.mocked(mocks.crypto_service.compare_passwords!).mockResolvedValue(true)
      vi.mocked(mocks.token_service.gen_access_token!).mockReturnValue(
        "access-token"
      )
      vi.mocked(mocks.token_service.gen_refresh_token!).mockReturnValue(
        "refresh-token"
      )
      vi.mocked(mocks.user_repository.update_refresh_token!).mockReturnValue(
        {} as any
      )

      const result = await service.sign_in(input)

      expect(result).toEqual(return_value)
    })

    it("should throw ApiError 404 when user not found", async () => {
      const input = make_create_user({ password: "raw-password" })

      vi.mocked(mocks.user_repository.find_by_email!).mockResolvedValue(null)

      await expect(service.sign_in(input)).rejects.toThrow(ApiError)
      await expect(service.sign_in(input)).rejects.toMatchObject({
        statusCode: 404,
      })
    })

    it("should send verification OTP email and throw ApiError 403 when account is not verified", async () => {
      const input = make_create_user({ password: "raw-password" })
      const found_user = make_user({ is_verified: false })

      vi.mocked(mocks.user_repository.find_by_email!).mockResolvedValue(
        found_user
      )
      vi.mocked(mocks.crypto_service.gen_numeric_otp!).mockReturnValue("123456")
      vi.mocked(mocks.redis_service.set_otp!).mockResolvedValue({} as any)
      vi.mocked(mocks.email_service.send_email!).mockResolvedValue()

      await expect(service.sign_in(input)).rejects.toThrow(ApiError)
      expect(mocks.crypto_service.gen_numeric_otp).toHaveBeenCalled()
      expect(mocks.redis_service.set_otp).toHaveBeenCalledWith(
        input.email,
        "123456"
      )
      expect(mocks.email_service.send_email).toHaveBeenCalledWith(
        found_user.email,
        "Your Verification Code",
        expect.stringContaining("123456")
      )
      await expect(service.sign_in(input)).rejects.toMatchObject({
        statusCode: 403,
      })
    })

    it("should throw ApiError 400 when password is incorrect", async () => {
      const input = make_create_user({ password: "wrong-password" })
      const found_user = make_user()

      vi.mocked(mocks.user_repository.find_by_email!).mockResolvedValue(
        found_user
      )
      vi.mocked(mocks.crypto_service.compare_passwords!).mockResolvedValue(
        false
      )

      await expect(service.sign_in(input)).rejects.toThrow(ApiError)
      await expect(service.sign_in(input)).rejects.toMatchObject({
        statusCode: 400,
      })
    })
  })

  describe("update_password", () => {
    let input: UpdatePassword

    beforeEach(() => {
      input = {
        old_password: "old-password",
        new_password: "new-password",
        id: "user-uuid-123",
      }
    })

    it("should update password and return updated user", async () => {
      const user = make_user()

      vi.mocked(mocks.user_repository.find_by_id!).mockResolvedValue(user)
      vi.mocked(mocks.crypto_service.compare_passwords!).mockResolvedValue(true)
      vi.mocked(mocks.crypto_service.hash_password!).mockResolvedValue(
        "hashed-password"
      )
      vi.mocked(mocks.user_repository.update_password!).mockResolvedValue(user)

      const result = await service.update_password(input)

      expect(result).toBe(user)
    })

    it("should throw ApiError 404 when user not found", async () => {
      vi.mocked(mocks.user_repository.find_by_id!).mockResolvedValue(null)

      await expect(
        service.update_password({ ...input, id: "nonexistent-id" })
      ).rejects.toThrow(ApiError)
      await expect(
        service.update_password({ ...input, id: "nonexistent-id" })
      ).rejects.toMatchObject({
        statusCode: 404,
      })
    })

    it("should throw ApiError 400 when old password is incorrect", async () => {
      const user = make_user()

      vi.mocked(mocks.user_repository.find_by_id!).mockResolvedValue(user)
      vi.mocked(mocks.crypto_service.compare_passwords!).mockResolvedValue(
        false
      )

      await expect(service.update_password(input)).rejects.toThrow(ApiError)
      await expect(service.update_password(input)).rejects.toMatchObject({
        statusCode: 400,
      })

      expect(mocks.crypto_service.compare_passwords).toHaveBeenCalledWith(
        input.old_password,
        user.password
      )
    })
  })

  describe("verify_otp", () => {
    const input: VerifyOtp = {
      email: "example@mail.com",
      input_otp: "123456",
    }

    it("should verify OTP and update in database", async () => {
      const user = make_user({ is_verified: false })

      vi.mocked(mocks.user_repository.find_by_email!).mockResolvedValue(user)
      vi.mocked(mocks.redis_service.verify_otp!).mockResolvedValue(true)
      vi.mocked(
        mocks.user_repository.update_verification_status!
      ).mockResolvedValue({} as any)

      await service.verify_otp(input)

      expect(mocks.user_repository.find_by_email).toHaveBeenCalledWith(
        input.email
      )
      expect(mocks.redis_service.verify_otp).toHaveBeenCalledWith(
        input.email,
        input.input_otp
      )
      expect(
        mocks.user_repository.update_verification_status
      ).toHaveBeenCalledWith(user.id, true)
    })

    it("should throw ApiError 404 when user not found", async () => {
      vi.mocked(mocks.user_repository.find_by_email!).mockResolvedValue(null)

      await expect(
        service.verify_otp({ ...input, email: "wrong-email" })
      ).rejects.toThrow(ApiError)
      await expect(
        service.verify_otp({ ...input, email: "wrong-email" })
      ).rejects.toMatchObject({
        statusCode: 404,
      })
    })

    it("should throw ApiError 400 when OTP is expired or invalid", async () => {
      vi.mocked(mocks.user_repository.find_by_email!).mockResolvedValue(
        make_user()
      )
      vi.mocked(mocks.redis_service.verify_otp!).mockResolvedValue(false)

      await expect(service.verify_otp(input)).rejects.toThrow(ApiError)
      await expect(service.verify_otp(input)).rejects.toMatchObject({
        statusCode: 400,
      })
    })
  })

  describe("resend_verification_otp", () => {
    const input: ResendVerificationOtp = {
      email: "example@mail.com",
    }

    it("should store OTP in redis and send verification email", async () => {
      const user = make_user()

      vi.mocked(mocks.user_repository.find_by_email!).mockResolvedValue(user)
      vi.mocked(mocks.crypto_service.gen_numeric_otp!).mockReturnValue("123456")
      vi.mocked(mocks.redis_service.set_otp!).mockResolvedValue({} as any)
      vi.mocked(mocks.email_service.send_email!).mockResolvedValue()

      await service.resend_verification_otp(input)

      expect(mocks.user_repository.find_by_email).toHaveBeenCalledWith(
        input.email
      )
      expect(mocks.crypto_service.gen_numeric_otp).toHaveBeenCalled()
      expect(mocks.redis_service.set_otp).toHaveBeenCalledWith(
        user.email,
        "123456"
      )
      expect(mocks.email_service.send_email).toHaveBeenCalledWith(
        user.email,
        "Your Verification Code",
        expect.stringContaining("123456")
      )
    })

    it("should throw ApiError 404 when user not found", async () => {
      vi.mocked(mocks.user_repository.find_by_email!).mockResolvedValue(null)

      await expect(
        service.resend_verification_otp({ email: "wrong-email" })
      ).rejects.toThrow(ApiError)
      await expect(
        service.resend_verification_otp({ email: "wrong-email" })
      ).rejects.toMatchObject({
        statusCode: 404,
      })

      expect(mocks.crypto_service.gen_numeric_otp).not.toHaveBeenCalled()
    })
  })

  describe("forgot_password", () => {
    const input: ForgotPassword = {
      email: "example@mail.com",
    }

    it("should store OTP in redis and send password reset email", async () => {
      const user = make_user()

      vi.mocked(mocks.user_repository.find_by_email!).mockResolvedValue(user)
      vi.mocked(mocks.crypto_service.gen_numeric_otp!).mockReturnValue("123456")
      vi.mocked(mocks.redis_service.set_otp!).mockResolvedValue({} as any)
      vi.mocked(mocks.email_service.send_email!).mockResolvedValue()

      await service.forgot_password(input)

      expect(mocks.user_repository.find_by_email).toHaveBeenCalledWith(
        input.email
      )
      expect(mocks.crypto_service.gen_numeric_otp).toHaveBeenCalled()
      expect(mocks.redis_service.set_otp).toHaveBeenCalledWith(
        input.email,
        "123456"
      )
      expect(mocks.email_service.send_email).toHaveBeenCalledWith(
        user.email,
        "Your Password Reset Code",
        expect.stringContaining("123456")
      )
    })

    it("should throw ApiError 404 when user not found", async () => {
      vi.mocked(mocks.user_repository.find_by_email!).mockResolvedValue(null)

      await expect(
        service.forgot_password({ email: "wrong-email" })
      ).rejects.toThrow(ApiError)
      await expect(
        service.forgot_password({ email: "wrong-email" })
      ).rejects.toMatchObject({
        statusCode: 404,
      })
      expect(mocks.crypto_service.gen_numeric_otp).not.toHaveBeenCalled()
    })
  })

  describe("reset_password", () => {
    let input: ResetPassword

    beforeEach(() => {
      input = {
        email: "example@mail.com",
        input_otp: "123456",
        new_password: "new-password-123",
      }
    })

    it("should reset password and return updated user", async () => {
      const user = make_user()

      vi.mocked(mocks.user_repository.find_by_email!).mockResolvedValue(user)
      vi.mocked(mocks.redis_service.verify_otp!).mockResolvedValue(true)
      vi.mocked(mocks.crypto_service.hash_password!).mockResolvedValue(
        "hashed-password"
      )
      vi.mocked(mocks.user_repository.update_password!).mockResolvedValue(user)

      const result = await service.reset_password(input)

      expect(result).toBe(user)
      expect(mocks.user_repository.find_by_email).toHaveBeenCalledWith(
        input.email
      )
      expect(mocks.redis_service.verify_otp).toHaveBeenCalledWith(
        input.email,
        input.input_otp
      )
      expect(mocks.crypto_service.hash_password).toHaveBeenCalledWith(
        input.new_password
      )
      expect(mocks.user_repository.update_password).toHaveBeenCalledWith(
        user.id,
        "hashed-password"
      )
    })

    it("should throw ApiError 404 when user not found", async () => {
      vi.mocked(mocks.user_repository.find_by_email!).mockResolvedValue(null)

      await expect(service.reset_password(input)).rejects.toThrow(ApiError)
      await expect(service.reset_password(input)).rejects.toMatchObject({
        statusCode: 404,
      })
    })

    it("should throw ApiError 400 when OTP is invalid or expired", async () => {
      vi.mocked(mocks.user_repository.find_by_email!).mockResolvedValue(
        make_user()
      )
      vi.mocked(mocks.redis_service.verify_otp!).mockResolvedValue(false)

      await expect(service.reset_password(input)).rejects.toThrow(ApiError)
      await expect(service.reset_password(input)).rejects.toMatchObject({
        statusCode: 400,
      })

      expect(mocks.crypto_service.hash_password).not.toHaveBeenCalled()
    })
  })

  describe("get_user", () => {
    it("should return user when found", async () => {
      const user = make_user()

      vi.mocked(mocks.user_repository.find_by_id!).mockResolvedValue(user)

      const result = await service.get_user("user-uuid-123")

      expect(result).toBe(user)
      expect(mocks.user_repository.find_by_id).toHaveBeenCalledWith(
        "user-uuid-123"
      )
    })

    it("should throw ApiError 404 when user not found", async () => {
      vi.mocked(mocks.user_repository.find_by_id!).mockResolvedValue(null)

      await expect(service.get_user("wrong-id")).rejects.toThrow(ApiError)
      await expect(service.get_user("wrong-id")).rejects.toMatchObject({
        statusCode: 404,
      })
    })
  })

  describe("delete_account", () => {
    it("should delete user account from database", async () => {
      vi.mocked(mocks.user_repository.delete_user!).mockResolvedValue({} as any)

      await service.delete_account("user-uuid-123")

      expect(mocks.user_repository.delete_user).toHaveBeenCalledWith(
        "user-uuid-123"
      )
    })
  })
})
