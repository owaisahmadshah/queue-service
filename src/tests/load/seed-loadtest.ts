import { pool } from "../../db/pool.js"
import { CryptoService } from "../../services/crypto-service.js"

const cryptoService = new CryptoService()
const baseURL = "http://127.0.0.1:3030"

const email = "owaisahmadqureshi019@gmail.com"
const password = "12345678"
const hashed_password = await cryptoService.hash_password(password)

try {
  const createdUser = await pool.query<{ id: string }>(
    `INSERT INTO users (email, password, is_verified)
     VALUES ($1, $2, $3)
     RETURNING id`,
    [email, hashed_password, true]
  )

  if (!createdUser.rows.length) {
    throw new Error("Error creating user")
  }

  const user_id = createdUser.rows[0]?.id
  if (!user_id) {
    throw new Error("Failed to create load test user")
  }

  const signInResponse = await fetch(`${baseURL}/api/v1/user/sign-in`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  })

  if (!signInResponse.ok) {
    throw new Error(`HTTP sign in error! Status: ${signInResponse.status}`)
  }

  const cookieHeader = signInResponse.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ")

  const authHeaders = {
    "Content-Type": "application/json",
    Cookie: cookieHeader,
  }

  const apiKeyResponse = await fetch(`${baseURL}/api/v1/api-key/create`, {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({ user_id, name: "first-key" }),
  })

  if (!apiKeyResponse.ok) {
    throw new Error(
      `HTTP create api key error! Status: ${apiKeyResponse.status}`
    )
  }

  const apiKeyResult = (await apiKeyResponse.json()) as {
    data: { key: string }
  }
  const apiKey = apiKeyResult.data.key

  const emailProviderResponse = await fetch(
    `${baseURL}/api/v1/email-provider/`,
    {
      method: "POST",
      headers: authHeaders,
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

  if (!emailProviderResponse.ok) {
    throw new Error(
      `HTTP email provider error! Status: ${emailProviderResponse.status}`
    )
  }

  console.log("API_KEY:", apiKey)
} finally {
  await pool.end()
}
