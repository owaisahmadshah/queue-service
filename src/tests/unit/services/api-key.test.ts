import { describe, vi, it, expect, beforeEach } from "vitest"
import type { QueryResult } from "pg"

import { make_api_key_repository } from "../../__mocks__/repositories.js"
import { make_crypto_service } from "../../__mocks__/services.js"
import { ApiKeyService } from "../../../services/api-key-service.js"
import { ApiError } from "../../../utils/api-error.js"

import type { ApiKeyRepository } from "../../../repositories/api-key-repository.js"
import type { CryptoService } from "../../../services/crypto-service.js"
import type { CreateApiKey, RevokeApiKey } from "../../../types/api-key-type.js"

const make_key: any = (overrides: ReturnType<typeof make_key> = {}): any => ({
  user_id: "user-uuid-123",
  name: "my-key",
  ...overrides,
})

const make_create_input: any = (overrides: Record<string, any>): any => ({
  id: "api-key-uuid-123",
  user: "user-uuid-123",
  key_hash: "hash-xyz",
  key_preview: "hash-xyz-preview",
  name: "my-key",
  created_at: new Date("2025-01-01T00:00:00Z"),
  last_used_at: new Date("2025-01-01T00:00:00Z"),
  revoked_at: null,
  ...overrides,
})

const make_mocks = () => ({
  api_key_repository: make_api_key_repository() as ApiKeyRepository,
  crypto_service: make_crypto_service() as CryptoService,
})

const make_service = (mocks: ReturnType<typeof make_mocks>) => {
  return new ApiKeyService(mocks.api_key_repository, mocks.crypto_service)
}

describe("ApiKeyService", () => {
  let mocks: ReturnType<typeof make_mocks>
  let service: ApiKeyService

  beforeEach(() => {
    mocks = make_mocks()
    service = make_service(mocks)
  })

  describe("create", () => {
    let input: CreateApiKey

    beforeEach(() => {
      input = make_create_input()
    })

    it("should create api and return raw api key", async () => {
      vi.mocked(mocks.crypto_service.generate_api_key!).mockReturnValue({
        key_hash: "hash-xyz",
        key_preview: "prev",
        raw_key: "raw-key",
      })
      vi.mocked(mocks.api_key_repository.create!).mockResolvedValue({
        rows: [
          {
            id: "api-key-uuid-123",
            user_id: "user-uuid-123",
            name: "my-key",
            created_at: new Date("2025-01-01T00:00:00Z"),
            revoked_at: null,
            key: "raw-key",
          },
        ],
      } as any)

      const result = await service.create(input)

      expect(result).toMatchObject({
        id: "api-key-uuid-123",
        user_id: "user-uuid-123",
        name: "my-key",
        created_at: new Date("2025-01-01T00:00:00Z"),
        revoked_at: null,
        key: "raw-key",
      })
      expect(mocks.api_key_repository.create).toHaveBeenCalledWith(
        input.user_id,
        "hash-xyz",
        "prev",
        input.name
      )
    })
  })

  describe("get_user_keys", () => {
    it("should return user keys", async () => {
      const rows = [
        {
          id: "key-uuid-1",
          name: "my-key",
        },
        {
          id: "key-uuid-2",
          name: "her-key",
        },
      ]

      vi.mocked(mocks.api_key_repository.get_keys_for_user!).mockResolvedValue({
        rowCount: 2,
        rows: rows,
      } as QueryResult<any>)

      const result = await service.get_user_keys("user-uuid")

      expect(result).toEqual(rows)
    })
  })

  describe("revoke_key", () => {
    let input: RevokeApiKey

    beforeEach(() => {
      input = {
        key_id: "key-uuid-123",
        user_id: "user-uuid-123",
      }
    })

    it("should revoke and return revoked key", async () => {
      const rows = [
        {
          id: "key-uuid-123",
          revoked_at: new Date(),
        },
      ]

      vi.mocked(mocks.api_key_repository.revoke_key!).mockResolvedValue({
        rows: rows,
        rowCount: 1,
      } as QueryResult<any>)

      const result = await service.revoke_key(input)

      expect(result).toEqual(rows[0])
      expect(mocks.api_key_repository.revoke_key).toHaveBeenCalledWith(
        input.key_id,
        input.user_id
      )
    })

    it("should throw ApiError 404 when key not found", async () => {
      vi.mocked(mocks.api_key_repository.revoke_key!).mockResolvedValue(
        null as any
      )

      await expect(
        service.revoke_key({ ...input, key_id: "nonexistent-id" })
      ).rejects.toThrow(ApiError)

      await expect(
        service.revoke_key({ ...input, key_id: "nonexistent-id" })
      ).rejects.toMatchObject(
        expect.objectContaining({
          statusCode: 404,
        })
      )
    })
  })

  describe("validate", () => {
    let input: string
    let rows: { id: string; revoked_at: Date; name: string }[]

    beforeEach(() => {
      input = "raw-key"
      rows = [
        {
          id: "key-uuid-123",
          revoked_at: new Date("2026-05-25T14:58:28.299Z"),
          name: "my-api-key",
        },
      ]
    })

    it("should validate api key and return key data", async () => {
      ;(rows[0] as any).revoked_at = null

      vi.mocked(mocks.crypto_service.hash_api_key!).mockResolvedValue(
        "hash-xyz"
      )
      vi.mocked(mocks.api_key_repository.find_by_hash!).mockResolvedValue({
        rows: rows,
        rowCount: 1,
      } as QueryResult<any>)
      vi.mocked(mocks.api_key_repository.update_last_used).mockResolvedValue(
        {} as any
      )

      const result = await service.validate(input)

      expect(result).toEqual(rows[0])
    })

    it("should throw ApiError 401 when key is invalid or revoked", async () => {
      vi.mocked(mocks.crypto_service.hash_api_key!).mockResolvedValue(
        "hash-xyz"
      )
      vi.mocked(mocks.api_key_repository.find_by_hash!).mockResolvedValue({
        rows: rows,
        rowCount: 1,
      } as QueryResult<any>)

      await expect(service.validate("revoked-key-id")).rejects.toThrow(ApiError)
      await expect(service.validate("revoked-key-id")).rejects.toMatchObject({
        statusCode: 401,
      })

      expect(mocks.api_key_repository.update_last_used).not.toHaveBeenCalled()
    })
  })
})
