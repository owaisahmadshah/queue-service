import { injectable } from "tsyringe"
import type { Pool, PoolClient } from "pg"
import type {
  DBEmailProvider,
  EmailProvider,
  EmailProviderResponse,
  EmailProviderType,
} from "../types/email-provider-type.js"
import { pool } from "../db/pool.js"

@injectable()
export class EmailProviderRepository {
  private get_tx(tx?: PoolClient): Pool | PoolClient {
    return tx ?? pool
  }

  async create(
    data: DBEmailProvider,
    tx?: PoolClient
  ): Promise<EmailProviderResponse> {
    const query = `
      INSERT INTO email_providers (
        user_id, name, provider, default_from_email,
        encrypted_api_key, key_preview, is_default
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING id, user_id, name, provider, default_from_email, key_preview, is_default, created_at, updated_at
    `
    const values = [
      data.user_id,
      data.name,
      data.provider,
      data.default_from_email,
      data.encrypted_api_key,
      data.key_preview,
      data.is_default ?? false,
    ]

    const executor = this.get_tx(tx)
    const { rows } = await executor.query(query, values)
    return rows[0]
  }

  async delete(
    id: string,
    user_id: string,
    tx?: PoolClient
  ): Promise<EmailProviderResponse | null> {
    const query = `
      DELETE FROM email_providers
      WHERE id = $1 AND user_id = $2
      RETURNING id, user_id, name, provider, default_from_email, key_preview, is_default, created_at, updated_at
    `
    const executor = this.get_tx(tx)
    const { rows } = await executor.query(query, [id, user_id])
    return rows[0] ?? null
  }

  async find_default_by_user_id(
    user_id: string,
    tx?: PoolClient
  ): Promise<{
    encrypted_api_key: string
    provider: EmailProviderType
    default_from_email: string
  } | null> {
    const query = `
      SELECT encrypted_api_key, provider, default_from_email
      FROM email_providers
      WHERE user_id = $1 AND is_default = TRUE
      LIMIT 1
    `
    const executor = this.get_tx(tx)
    const { rows } = await executor.query(query, [user_id])
    return rows[0] ?? null
  }

  async unset_default(user_id: string, tx?: PoolClient): Promise<void> {
    const executor = this.get_tx(tx)
    await executor.query(
      `UPDATE email_providers SET is_default = FALSE, updated_at = NOW() WHERE user_id = $1 AND is_default = TRUE`,
      [user_id]
    )
  }

  async list_by_user_id(
    user_id: string,
    tx?: PoolClient
  ): Promise<EmailProvider[]> {
    const query = `
      SELECT
        ep.id,
        ep.name,
        ep.provider,
        ep.default_from_email,
        ep.key_preview,
        ep.is_default,
        ep.created_at,
        ep.updated_at,
        json_build_object(
          'id', u.id,
          'email', u.email,
          'created_at', u.created_at
        ) AS user
      FROM email_providers ep
      JOIN users u ON u.id = ep.user_id
      WHERE ep.user_id = $1
      ORDER BY ep.is_default DESC, ep.created_at DESC
    `
    const executor = this.get_tx(tx)
    const { rows } = await executor.query(query, [user_id])
    return rows
  }

  async set_default(
    user_id: string,
    id: string,
    tx?: PoolClient
  ): Promise<EmailProvider | null> {
    const executor = this.get_tx(tx)

    const exists_query = `
      SELECT id FROM email_providers
      WHERE id = $1 AND user_id = $2
      LIMIT 1
    `
    const existing = await executor.query(exists_query, [id, user_id])
    if (!existing.rows[0]) {
      return null
    }

    await executor.query(
      `
        UPDATE email_providers
        SET is_default = FALSE, updated_at = NOW()
        WHERE user_id = $1 AND is_default = TRUE AND id <> $2
      `,
      [user_id, id]
    )

    const update_query = `
      WITH updated AS (
        UPDATE email_providers
        SET is_default = TRUE, updated_at = NOW()
        WHERE id = $1 AND user_id = $2
        RETURNING id, user_id, name, provider, default_from_email, key_preview, is_default, created_at, updated_at
      )
      SELECT
        up.id,
        up.name,
        up.provider,
        up.default_from_email,
        up.key_preview,
        up.is_default,
        up.created_at,
        up.updated_at,
        json_build_object(
          'id', u.id,
          'email', u.email,
          'created_at', u.created_at
        ) AS user
      FROM updated up
      JOIN users u ON u.id = up.user_id
    `
    const { rows } = await executor.query(update_query, [id, user_id])
    return rows[0] ?? null
  }
}
