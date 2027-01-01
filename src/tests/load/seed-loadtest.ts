import "reflect-metadata"

import { writeFileSync } from "node:fs"

import { pool } from "../../db/pool.js"
import { CryptoService } from "../../services/crypto-service.js"

interface CreateApiKeyResponse {
  statusCode: number
  data: {
    id: string
    user_id: string
    name: string | undefined
    created_at: string
    revoked_at: null
    key: string
  }
  message: string
}

export async function seedData(key_count = 10): Promise<string[]> {
  const crypto_service = new CryptoService()
  const base_url =
    process.env.LOAD_TEST_BASE_URL ??
    `http://127.0.0.1:${process.env.PORT ?? 3031}`

  const email = "owaisahmadqureshi019@gmail.com"
  const password = "12345678"
  const hashed_password = await crypto_service.hash_password(password)

  try {
    const created_user = await pool.query<{ id: string }>(
      `INSERT INTO users (email, password, is_verified)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [email, hashed_password, true]
    )

    const user_id = created_user.rows[0]?.id
    if (!user_id) {
      throw new Error("Failed to create load test user")
    }

    const sign_in_response = await fetch(`${base_url}/api/v1/user/sign-in`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    })

    if (!sign_in_response.ok) {
      throw new Error(`HTTP sign in error! Status: ${sign_in_response.status}`)
    }

    const cookie_header = sign_in_response.headers
      .getSetCookie()
      .map((cookie) => cookie.split(";")[0])
      .join("; ")

    const auth_headers = {
      "Content-Type": "application/json",
      Cookie: cookie_header,
    }

    const api_keys: string[] = []

    for (let i = 0; i < key_count; i++) {
      const api_key_response = await fetch(
        `${base_url}/api/v1/api-key/create`,
        {
          method: "POST",
          headers: auth_headers,
          body: JSON.stringify({ user_id, name: `loadtest-key-${i + 1}` }),
        }
      )

      if (!api_key_response.ok) {
        throw new Error(
          `HTTP create api key error! Status: ${api_key_response.status}`
        )
      }

      const api_key_result =
        (await api_key_response.json()) as CreateApiKeyResponse
      api_keys.push(api_key_result.data.key)
    }

    const email_provider_response = await fetch(
      `${base_url}/api/v1/email-provider/`,
      {
        method: "POST",
        headers: auth_headers,
        body: JSON.stringify({
          user_id,
          name: "resend-1",
          provider: "resend",
          default_from_email: "owais@company.io",
          api_key: process.env.RESEND_TEST_API_KEY ?? "re_test_placeholder",
          is_default: true,
        }),
      }
    )

    if (!email_provider_response.ok) {
      throw new Error(
        `HTTP email provider error! Status: ${email_provider_response.status}`
      )
    }

    writeFileSync("src/tests/load/keys.json", JSON.stringify(api_keys, null, 2))
    return api_keys
  } finally {
    await pool.end()
  }
}

await seedData()
