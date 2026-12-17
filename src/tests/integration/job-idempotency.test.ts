import "reflect-metadata"
import "dotenv/config"
import { describe, it, expect, beforeAll, afterAll } from "vitest"
import crypto from "node:crypto"

import { pool } from "../../db/pool.js"
import { NotificationJobRepository } from "../../repositories/notification-job-repository.js"
import { OutboxRepository } from "../../repositories/outbox-jobs-repository.js"
import { CryptoService } from "../../services/crypto-service.js"
import { NotificationJobService } from "../../services/notification-job-service.js"

describe("Job idempotency (integration)", () => {
  const user_email = `idempotency-test-${crypto.randomUUID()}@example.com`
  let user_id: string
  let service: NotificationJobService

  beforeAll(async () => {
    const { rows } = await pool.query(
      `INSERT INTO users (email, password, is_verified) VALUES ($1, $2, true) RETURNING id`,
      [user_email, "hashed-password"]
    )
    user_id = rows[0].id

    service = new NotificationJobService(
      new NotificationJobRepository(),
      new CryptoService(),
      {} as any, // queue not used in create()
      {} as any, // delivery logs not used in create()
      {} as any, // dead letter logs not used in create()
      new OutboxRepository(),
      {} as any // email provider not used for webhook channel
    )
  })

  afterAll(async () => {
    if (user_id) {
      await pool.query(`DELETE FROM notification_jobs WHERE user_id = $1`, [
        user_id,
      ])
      await pool.query(`DELETE FROM users WHERE id = $1`, [user_id])
    }
    await pool.end()
  })

  it("creates exactly one job and one outbox row for 20 concurrent identical requests", async () => {
    const idempotency_key = `race-${crypto.randomUUID()}`
    const input = {
      user_id,
      channel: "webhook" as const,
      priority: 0,
      idempotency_key,
      payload: {
        url: "https://example.com/hook",
        method: "POST",
        data: { event: "test", job_id: "1", timestamp: "2026-12-17", body: {} },
      },
    }

    const results = await Promise.all(
      Array.from({ length: 20 }, () => service.create(input))
    )

    const unique_ids = new Set(results.map((r) => r.id))
    expect(unique_ids.size).toBe(1)

    const job_id = results[0]!.id

    const jobs_count = await pool.query(
      `SELECT COUNT(*)::int AS count FROM notification_jobs WHERE user_id = $1 AND idempotency_key = $2`,
      [user_id, idempotency_key]
    )
    expect(jobs_count.rows[0].count).toBe(1)

    const outbox_count = await pool.query(
      `SELECT COUNT(*)::int AS count FROM outbox_jobs WHERE job_id = $1`,
      [job_id]
    )
    expect(outbox_count.rows[0].count).toBe(1)

    // Same key, different payload --> 409
    await expect(
      service.create({
        ...input,
        priority: 5,
      })
    ).rejects.toMatchObject({ statusCode: 409 })
  })
})
