import { Pool, type PoolClient } from "pg"

import { env } from "../config/env.js"

export const pool = new Pool({
  user: env.POSTGRES_USER,
  host: env.POSTGRES_HOST,
  database: env.POSTGRES_DATABASE,
  password: env.POSTGRES_PASSWORD,
  port: env.POSTGRES_PORT,
})

export async function with_transaction<T>(
  fn: (tx: PoolClient) => Promise<T>
): Promise<T> {
  const tx = await pool.connect()
  try {
    await tx.query("BEGIN")
    const result = await fn(tx)
    await tx.query("COMMIT")
    return result
  } catch (error) {
    await tx.query("ROLLBACK")
    throw error
  } finally {
    tx.release()
  }
}

export async function ping_postgres(): Promise<void> {
  await pool.query("SELECT 1")
}
