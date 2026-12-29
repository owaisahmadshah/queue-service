export interface IdempotencyPayload {
  channel: string
  payload: Record<string, any>
  priority: number
  user_id: string
  scheduled_at?: string
}
