import { z } from "zod"

import type { NotificationJobChannel } from "./notification-job-type.js"
import type { EmailJobPayload, WebhookJobPayload } from "./payload-type.js"

export const dead_letter_logs_pag_schema = z.object({
  limit: z.coerce.number().int().positive().max(100).default(20),
  cursor: z
    .string()
    .optional()
    .nullable()
    .transform((val) => {
      if (!val || val === "null" || val === "undefined") {
        return null
      }

      try {
        const parsed = JSON.parse(val)

        return z.object({ died_at: z.string(), id: z.string() }).parse(parsed)
      } catch {
        return null
      }
    }),
})

export const dead_letter_logs_pag_request_schema = z.object({
  query: dead_letter_logs_pag_schema,
})

export const get_dead_log_by_id_schema = z.object({
  id: z.string(),
})

export const get_dead_log_by_id_request_schema = z.object({
  params: get_dead_log_by_id_schema,
})

export const delete_dead_letter_log_by_id_request_schema =
  get_dead_log_by_id_request_schema

export const replay_log_request_schema = get_dead_log_by_id_request_schema

export type GetLogById = z.infer<typeof get_dead_log_by_id_schema>
export type DeleteLogById = GetLogById
export type ReplayLog = GetLogById

export type DeadLetterLogsPag = z.infer<typeof dead_letter_logs_pag_schema>

export interface DeadLetterLog {
  id: string
  original_job_id: string
  channel: NotificationJobChannel
  payload: WebhookJobPayload | EmailJobPayload
  failure_reason: string
  final_error: string
  died_at: Date
}

export type CreateDeadLetterLog = Omit<DeadLetterLog, "id" | "died_at">

export type DeadLetterLogResponse = DeadLetterLog

export type PaginatedDeadLetterLogsResponse = {
  data: DeadLetterLogResponse[]
  has_more: boolean
  next_cursor: { died_at: string; id: string } | null
}
