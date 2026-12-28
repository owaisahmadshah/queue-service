import { pool } from "../db/pool.js"
import { env } from "../config/env.js"
import logger from "../utils/logger.js"

const BATCH_PAUSE_MS = 100

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export class RetentionService {
  private timer: NodeJS.Timeout | null = null
  private is_running = false
  private is_stopping = false
  private in_flight: Promise<void> | null = null

  async run_cleanup(): Promise<{
    delivery_logs_deleted: number
    outbox_jobs_deleted: number
  }> {
    if (this.is_running) {
      logger.warn("Retention cleanup skipped: previous run still in progress")
      return { delivery_logs_deleted: 0, outbox_jobs_deleted: 0 }
    }

    if (this.is_stopping) {
      return { delivery_logs_deleted: 0, outbox_jobs_deleted: 0 }
    }

    this.is_running = true

    try {
      const delivery_logs_deleted = await this.delete_in_batches(
        `
        WITH to_delete AS (
          SELECT id
          FROM delivery_logs
          WHERE attempted_at < NOW() - ($1::int * INTERVAL '1 day')
          LIMIT $2
        )
        DELETE FROM delivery_logs d
        USING to_delete
        WHERE d.id = to_delete.id
        `,
        [env.DELIVERY_LOG_RETENTION_DAYS, env.RETENTION_BATCH_SIZE],
        "delivery_logs"
      )

      const outbox_jobs_deleted = this.is_stopping
        ? 0
        : await this.delete_in_batches(
            `
            WITH to_delete AS (
              SELECT id
              FROM outbox_jobs
              WHERE status = 'processed'
                AND created_at < NOW() - ($1::int * INTERVAL '1 day')
              LIMIT $2
            )
            DELETE FROM outbox_jobs o
            USING to_delete
            WHERE o.id = to_delete.id
            `,
            [env.OUTBOX_RETENTION_DAYS, env.RETENTION_BATCH_SIZE],
            "outbox_jobs"
          )

      logger.info("Retention cleanup completed", {
        delivery_logs_deleted,
        outbox_jobs_deleted,
        stopped_early: this.is_stopping,
      })

      return { delivery_logs_deleted, outbox_jobs_deleted }
    } finally {
      this.is_running = false
    }
  }

  private async delete_in_batches(
    query: string,
    params: [number, number],
    table_name: string
  ): Promise<number> {
    let total_deleted = 0
    const batch_size = params[1]

    while (!this.is_stopping) {
      const result = await pool.query(query, params)
      const deleted = result.rowCount ?? 0
      total_deleted += deleted

      if (deleted < batch_size) break

      logger.debug("Retention batch deleted", { table_name, deleted })

      if (this.is_stopping) break
      await sleep(BATCH_PAUSE_MS)
    }

    return total_deleted
  }

  private track_run(error_message: string): void {
    if (this.is_stopping || this.in_flight) return

    this.in_flight = this.run_cleanup()
      .then(() => undefined)
      .catch((error) => {
        logger.error(error_message, { error })
      })
      .finally(() => {
        this.in_flight = null
      })
  }

  start(): void {
    this.is_stopping = false

    // Run once shortly after startup, then on interval
    this.track_run("Initial retention cleanup failed")

    this.timer = setInterval(() => {
      this.track_run("Scheduled retention cleanup failed")
    }, env.RETENTION_INTERVAL_MS)

    this.timer.unref()
    logger.info("Retention scheduler started", {
      interval_ms: env.RETENTION_INTERVAL_MS,
      delivery_log_retention_days: env.DELIVERY_LOG_RETENTION_DAYS,
      outbox_retention_days: env.OUTBOX_RETENTION_DAYS,
    })
  }

  async stop(): Promise<void> {
    this.is_stopping = true

    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }

    if (this.in_flight) {
      await this.in_flight
    }
  }
}
