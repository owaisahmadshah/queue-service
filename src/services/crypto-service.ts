import { injectable } from "tsyringe"
import bcrypt from "bcrypt"
import crypto from "node:crypto"
import type { IdempotencyPayload } from "../types/idempotency-payload-type.js"
import { env } from "../config/env.js"

@injectable()
export class CryptoService {
  private readonly algorithm = "aes-256-gcm" as const
  private readonly iv_length = 12
  private readonly tag_length = 16
  private readonly encryption_key: Buffer

  constructor() {
    const raw_key = env.ENCRYPTION_KEY

    const key = /^[0-9a-fA-F]{64}$/.test(raw_key)
      ? Buffer.from(raw_key, "hex")
      : Buffer.from(raw_key, "base64")

    if (key.length !== 32) {
      throw new Error("ENCRYPTION_KEY must be exactly 32 bytes (256 bits).")
    }

    this.encryption_key = key
  }

  async hash_password(password: string, salt_or_rounds?: number) {
    return await bcrypt.hash(password, salt_or_rounds ?? 10)
  }

  async compare_passwords(plain: string, hashed: string): Promise<boolean> {
    return await bcrypt.compare(plain, hashed)
  }

  generate_api_key(PREFIX: string) {
    const entropy = crypto.randomBytes(32).toString("base64url")
    const raw_key = `${PREFIX}${entropy}`

    const key_hash = this.hash_api_key(raw_key)
    const key_preview = raw_key.substring(0, 9)

    return { key_hash, key_preview, raw_key }
  }

  hash_api_key(raw_key: string) {
    return crypto.createHash("sha256").update(raw_key).digest("hex")
  }

  gen_idempotency_key_fingerprint(data: IdempotencyPayload): string {
    const ordered = Object.keys(data)
      .sort()
      .reduce((obj: any, key: string) => {
        obj[key] = (data as any)[key]
        return obj
      }, {})

    return crypto
      .createHash("sha256")
      .update(JSON.stringify(ordered))
      .digest("hex")
  }

  public gen_numeric_otp(length: number = 6): string {
    if (length < 4 || length > 10) {
      throw new Error("OTP length must be between 4 and 10 digits for safety.")
    }

    const min = Math.pow(10, length - 1)
    const max = Math.pow(10, length) - 1

    const secure_number = crypto.randomInt(min, max + 1)

    return secure_number.toString()
  }

  public encrypt(secret_token: string): {
    encrypted_api_key: string
    key_preview: string
  } {
    const iv = crypto.randomBytes(this.iv_length)
    const cipher = crypto.createCipheriv(
      this.algorithm,
      this.encryption_key,
      iv,
      { authTagLength: this.tag_length }
    )

    const encrypted = Buffer.concat([
      cipher.update(secret_token, "utf-8"),
      cipher.final(),
    ])

    const auth_tag = cipher.getAuthTag()

    const encrypted_api_key = `${iv.toString("base64")}:${auth_tag.toString("base64")}:${encrypted.toString("base64")}`
    return {
      encrypted_api_key,
      key_preview: this.build_key_preview(secret_token),
    }
  }

  public decrypt(packed_payload: string): string {
    const parts = packed_payload.split(":")
    if (parts.length !== 3) {
      throw new Error("Invalid encrypted payload format.")
    }

    const [iv_b64, tag_b64, cipher_b64] = parts

    if (!iv_b64 || !tag_b64 || !cipher_b64) {
      throw new Error("Incorrect payload.")
    }

    const iv = Buffer.from(iv_b64, "base64")
    const auth_tag = Buffer.from(tag_b64, "base64")
    const ciphertext = Buffer.from(cipher_b64, "base64")

    if (iv.length !== this.iv_length || auth_tag.length !== this.tag_length) {
      throw new Error("Invalid IV or authentication tag length.")
    }

    const decipher = crypto.createDecipheriv(
      this.algorithm,
      this.encryption_key,
      iv,
      {
        authTagLength: this.tag_length,
      }
    )

    decipher.setAuthTag(auth_tag)

    try {
      const decrypted = Buffer.concat([
        decipher.update(ciphertext),
        decipher.final(),
      ])
      return decrypted.toString("utf8")
    } catch {
      throw new Error(
        "Decryption failed: invalid key, AAD, or tampered payload."
      )
    }
  }

  private build_key_preview(secret_token: string): string {
    if (secret_token.length <= 8) {
      return `${secret_token.slice(0, 2)}...`
    }
    return `${secret_token.slice(0, 7)}...`
  }
}
