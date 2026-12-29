import { injectable } from "tsyringe"
import type { WebhookJobPayload } from "../types/payload-type.js"
import { WEBHOOK_DEF_TIMEOUT } from "../config/constants.js"
import { PermanentWebhookError } from "../utils/permanent-webhook-error.js"

@injectable()
export class WebhookService {
  async send_webhook(payload: WebhookJobPayload) {
    const timeout_ms = payload.timeout_ms ?? WEBHOOK_DEF_TIMEOUT

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), timeout_ms)

    let response: Response

    try {
      response = await fetch(payload.url, {
        method: payload.method,
        headers: {
          "Content-Type": "application/json",
          ...payload.headers,
        },
        body: JSON.stringify(payload.data),
        signal: controller.signal,
      })
    } catch (error) {
      throw new Error(
        error instanceof Error && error.name === "AbortError"
          ? `Webhook timed out after ${timeout_ms}ms`
          : `Network error: ${error instanceof Error ? error.message : "Unknown"}`
      )
    } finally {
      clearTimeout(timeout)
    }

    const is_temporary = [408, 429].includes(response.status)

    if (response.status >= 400 && response.status < 500 && !is_temporary) {
      throw new PermanentWebhookError(
        `Webhook rejected with ${response.status}, not retrying`
      )
    }

    if (response.status >= 500 || is_temporary) {
      throw new Error(`Webhook failed with ${response.status}, will retry`)
    }
  }
}
