import { describe, it, expect, vi, afterEach } from "vitest"

import { ResendAdapter } from "../../../adapters/email/resend.adapter.js"
import { PermanentDeliveryError } from "../../../utils/permanent-delivery-error.js"

describe("ResendAdapter", () => {
  const adapter = new ResendAdapter()
  const credentials = {
    api_key: "re_test_key",
    default_from_email: "default@example.com",
  }

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("sends email using payload.from or falls back to default_from_email", async () => {
    const fetch_spy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ id: "msg_123" }),
    } as Response)

    const result = await adapter.send(
      { to: "user@example.com", subject: "Hi", html: "<p>Hello</p>" },
      credentials
    )

    expect(result).toEqual({ provider_message_id: "msg_123" })
    expect(fetch_spy).toHaveBeenCalledWith(
      "https://api.resend.com/emails",
      expect.objectContaining({
        method: "POST",
        headers: {
          Authorization: "Bearer re_test_key",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: "default@example.com",
          to: "user@example.com",
          subject: "Hi",
          html: "<p>Hello</p>",
        }),
      })
    )
  })

  it.each([429, 500, 503])(
    "throws a retryable Error on HTTP %i",
    async (status) => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue({
        ok: false,
        status,
        text: async () => "rate limited or outage",
      } as Response)

      const promise = adapter.send(
        { to: "user@example.com", subject: "Hi", html: "<p>Hello</p>" },
        credentials
      )

      await expect(promise).rejects.toThrow(Error)
      await expect(promise).rejects.not.toThrow(PermanentDeliveryError)
    }
  )

  it.each([401, 403, 422])(
    "throws PermanentDeliveryError on non-retryable HTTP %i",
    async (status) => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue({
        ok: false,
        status,
        text: async () => "invalid api key or unverified domain",
      } as Response)

      await expect(
        adapter.send(
          { to: "user@example.com", subject: "Hi", html: "<p>Hello</p>" },
          credentials
        )
      ).rejects.toThrow(PermanentDeliveryError)
    }
  )
})
