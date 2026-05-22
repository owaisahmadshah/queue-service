export interface WebhookJobPayload<T = Record<string, any>> {
  url: string
  method: "POST" | "PUT" | "PATCH"
  headers?: Record<string, string>
  timeout_ms?: number
  data: {
    event: string // "notification.sent", "user.created"
    job_id: string
    timestamp: string
    body: T
  }
}

export interface EmailJobPayload {
  to: string | string[]
  from?: string
  subject: string
  html?: string
}
