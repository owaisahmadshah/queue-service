import { describe, it, expect, vi, beforeEach } from "vitest"

import { EmailProviderService } from "../../../services/email-provider-service.js"
import { make_email_provider_repository } from "../../__mocks__/repositories.js"
import { make_crypto_service } from "../../__mocks__/services.js"
import { mock_tx, with_transaction } from "../../__mocks__/pool.js"
import { ApiError } from "../../../utils/api-error.js"
import type { EmailProviderRepository } from "../../../repositories/email-provider-repository.js"
import type { CryptoService } from "../../../services/crypto-service.js"

const make_provider = (overrides: Record<string, any> = {}) => ({
  id: "provider-uuid-123",
  user_id: "user-uuid-123",
  name: "Production Resend",
  provider: "resend" as const,
  default_from_email: "noreply@example.com",
  key_preview: "re_1234...",
  is_default: true,
  created_at: new Date("2026-01-01T00:00:00Z"),
  updated_at: new Date("2026-01-01T00:00:00Z"),
  ...overrides,
})

describe("EmailProviderService", () => {
  let repo: ReturnType<typeof make_email_provider_repository>
  let crypto: ReturnType<typeof make_crypto_service>
  let service: EmailProviderService

  beforeEach(() => {
    repo = make_email_provider_repository()
    crypto = make_crypto_service()
    service = new EmailProviderService(
      repo as EmailProviderRepository,
      crypto as CryptoService
    )
    vi.mocked(with_transaction).mockClear()
  })

  describe("create", () => {
    it("encrypts the API key, unsets previous default when is_default is true, and creates provider", async () => {
      const created = make_provider()
      vi.mocked(crypto.encrypt!).mockReturnValue({
        encrypted_api_key: "iv:tag:cipher",
        key_preview: "re_1234...",
      })
      vi.mocked(repo.list_by_user_id!).mockResolvedValue([
        { ...created, is_default: true } as any,
      ])
      vi.mocked(repo.unset_default!).mockResolvedValue()
      vi.mocked(repo.create!).mockResolvedValue(created)

      const result = await service.create({
        user_id: "user-uuid-123",
        name: "Production Resend",
        provider: "resend",
        default_from_email: "noreply@example.com",
        api_key: "re_1234567890",
        is_default: true,
      })

      expect(result).toEqual(created)
      expect(crypto.encrypt).toHaveBeenCalledWith("re_1234567890")
      expect(repo.unset_default).toHaveBeenCalledWith("user-uuid-123", mock_tx)
      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          encrypted_api_key: "iv:tag:cipher",
          key_preview: "re_1234...",
          is_default: true,
        }),
        mock_tx
      )
    })

    it("does not unset default when creating a non-default provider", async () => {
      const created = make_provider({ is_default: false })
      vi.mocked(crypto.encrypt!).mockReturnValue({
        encrypted_api_key: "iv:tag:cipher",
        key_preview: "re_1234...",
      })
      vi.mocked(repo.list_by_user_id!).mockResolvedValue([
        make_provider({ is_default: true }) as any,
      ])
      vi.mocked(repo.create!).mockResolvedValue(created)

      await service.create({
        user_id: "user-uuid-123",
        name: "Backup Resend",
        provider: "resend",
        default_from_email: "backup@example.com",
        api_key: "re_1234567890",
        is_default: false,
      })

      expect(repo.unset_default).not.toHaveBeenCalled()
    })
  })

  describe("find_default_by_user_id", () => {
    it("returns null when user has no default provider", async () => {
      vi.mocked(repo.find_default_by_user_id!).mockResolvedValue(null)

      const result = await service.find_default_by_user_id("user-uuid-123")

      expect(result).toBeNull()
      expect(crypto.decrypt).not.toHaveBeenCalled()
    })

    it("decrypts and returns credentials when default provider exists", async () => {
      vi.mocked(repo.find_default_by_user_id!).mockResolvedValue({
        encrypted_api_key: "iv:tag:cipher",
        provider: "resend",
        default_from_email: "noreply@example.com",
      })
      vi.mocked(crypto.decrypt!).mockReturnValue("re_decrypted_key")

      const result = await service.find_default_by_user_id("user-uuid-123")

      expect(result).toEqual({
        api_key: "re_decrypted_key",
        provider: "resend",
        default_from_email: "noreply@example.com",
      })
    })
  })

  describe("set_default", () => {
    it("updates default provider in a transaction", async () => {
      const updated = make_provider() as any
      vi.mocked(repo.set_default!).mockResolvedValue(updated)

      const result = await service.set_default(
        "user-uuid-123",
        "provider-uuid-123"
      )

      expect(result).toEqual(updated)
      expect(repo.set_default).toHaveBeenCalledWith(
        "user-uuid-123",
        "provider-uuid-123",
        mock_tx
      )
    })

    it("throws 404 when provider does not exist", async () => {
      vi.mocked(repo.set_default!).mockResolvedValue(null)

      await expect(
        service.set_default("user-uuid-123", "missing-id")
      ).rejects.toMatchObject({ statusCode: 404 })
    })
  })

  describe("delete", () => {
    it("deletes and returns provider", async () => {
      const deleted = make_provider()
      vi.mocked(repo.delete!).mockResolvedValue(deleted)

      const result = await service.delete({
        id: "provider-uuid-123",
        user_id: "user-uuid-123",
      })

      expect(result).toEqual(deleted)
    })

    it("throws 404 when provider does not exist", async () => {
      vi.mocked(repo.delete!).mockResolvedValue(null)

      await expect(
        service.delete({ id: "missing-id", user_id: "user-uuid-123" })
      ).rejects.toThrow(ApiError)
    })
  })
})
