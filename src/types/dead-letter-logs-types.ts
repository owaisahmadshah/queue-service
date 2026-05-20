import type { NotificationJobChannel } from "./notification_job-type.js"

export interface DeadLetterLog {
  id: string
  original_job_id: string
  channel: NotificationJobChannel
  payload: Record<string, unknown>
  failure_reason: string
  final_error: string
  died_at: Date
}

export type CreateDeadLetterLog = Omit<DeadLetterLog, "id" | "died_at">

export type DeadLetterLogResponse = DeadLetterLog
