import { injectable } from "tsyringe"

import type {
  EmailDeliveryResult,
  EmailProviderCredentials,
  EmailProviderPort,
} from "../../ports/notification-channel.port.js"
import type { EmailJobPayload } from "../../types/payload-type.js"
import { PermanentDeliveryError } from "../../utils/permanent-delivery-error.js"
import { env } from "../../config/env.js"

@injectable()
export class ResendAdapter implements EmailProviderPort {
  readonly provider: "resend" = "resend" as const

  async send(
    payload: EmailJobPayload,
    credentials: EmailProviderCredentials
  ): Promise<EmailDeliveryResult> {
    const response = await fetch(env.RESEND_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${credentials.api_key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: payload.from ?? credentials.default_from_email,
        to: payload.to,
        subject: payload.subject,
        html: payload.html,
      }),
    })

    if (response.ok) {
      const body = (await response.json()) as { id?: string }
      return { provider_message_id: body.id }
    }

    const error_text = await response.text()

    // 429 (rate limit) and 5xx (Resend outage) are transient = BullMQ should retry
    if (response.status === 429 || response.status >= 500) {
      throw new Error(
        `Resend temporary failure (${response.status}): ${error_text}`
      )
    }

    // Other 4xx (401 bad key, 403 unverified domain, 422 bad payload) = permanent
    throw new PermanentDeliveryError(
      `Resend rejected email (${response.status}): ${error_text}`
    )
  }
}
