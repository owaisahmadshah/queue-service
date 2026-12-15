import { inject, injectable } from "tsyringe"
import { EmailProviderRepository } from "../repositories/email-provider-repository.js"
import { CryptoService } from "./crypto-service.js"
import type {
  CreateEmailProvider,
  DeleteEmailProvider,
  EmailProvider,
  EmailProviderResponse,
  EmailProviderType,
} from "../types/email-provider-type.js"
import { ApiError } from "../utils/api-error.js"
import { with_transaction } from "../db/pool.js"

@injectable()
export class EmailProviderService {
  constructor(
    @inject(EmailProviderRepository)
    private readonly repo: EmailProviderRepository,
    @inject(CryptoService) private crypto_service: CryptoService
  ) {}

  async create(data: CreateEmailProvider): Promise<EmailProviderResponse> {
    const { api_key, is_default, ...other } = data
    const encrypted_keys = this.crypto_service.encrypt(api_key)

    return await with_transaction(async (tx) => {
      const existing = await this.repo.list_by_user_id(data.user_id!, tx)
      // TODO: Check if the is_default is boolean after transform in body.validated
      const corrected_is_default =
        (is_default as unknown) === "true" || is_default === true
      const should_be_default = corrected_is_default ?? existing.length === 0

      if (should_be_default) {
        // Clear any existing default before inserting a new default row
        // so idx_one_default_provider_per_user never throws 23505
        const current_default = existing.find((p) => p.is_default)
        if (current_default) {
          await this.repo.unset_default(data.user_id!, tx)
        }
      }

      return await this.repo.create(
        {
          ...other,
          is_default: should_be_default,
          encrypted_api_key: encrypted_keys.encrypted_api_key,
          key_preview: encrypted_keys.key_preview,
        },
        tx
      )
    })
  }

  async delete(data: DeleteEmailProvider): Promise<EmailProviderResponse> {
    const provider = await this.repo.delete(data.id, data.user_id!)

    if (!provider) {
      throw new ApiError(404, "Provider not found")
    }

    return provider
  }

  // Used internally by /notify check and EmailWorker delivery
  async find_default_by_user_id(user_id: string): Promise<{
    api_key: string
    provider: EmailProviderType
    default_from_email: string
  } | null> {
    const record = await this.repo.find_default_by_user_id(user_id)

    if (!record) {
      return null
    }

    return {
      api_key: this.crypto_service.decrypt(record.encrypted_api_key),
      provider: record.provider,
      default_from_email: record.default_from_email,
    }
  }

  async list_by_user_id(user_id: string): Promise<EmailProvider[]> {
    return await this.repo.list_by_user_id(user_id)
  }

  async set_default(user_id: string, id: string): Promise<EmailProvider> {
    const updated = await with_transaction(async (tx) => {
      return await this.repo.set_default(user_id, id, tx)
    })

    if (!updated) {
      throw new ApiError(404, "Provider not found")
    }

    return updated
  }
}
