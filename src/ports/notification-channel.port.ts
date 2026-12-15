import type { EmailJobPayload } from "../types/payload-type.js"
import type { EmailProviderType } from "../types/email-provider-type.js"

export interface EmailProviderCredentials {
  api_key: string
  default_from_email: string
}

export interface EmailDeliveryResult {
  provider_message_id?: string
}

export interface EmailProviderPort {
  readonly provider: EmailProviderType
  send(
    payload: EmailJobPayload,
    credentials: EmailProviderCredentials
  ): Promise<EmailDeliveryResult>
}
