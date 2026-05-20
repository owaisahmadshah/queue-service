import type { TNotificationJobChannel } from "./notification_job-type.js"

export type TDeadLetterLog = {
  id: string
  original_job_id: string
  channel: TNotificationJobChannel
  payload: Record<string, unknown>
  failure_reason: string
  final_error: string
  died_at: Date
}

export type TCreateDeadLetterLog = Omit<TDeadLetterLog, "id" | "died_at">

export type TDeadLetterLogResponse = TDeadLetterLog
