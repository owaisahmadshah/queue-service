export class PermanentWebhookError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "PermanentWebhookError"
  }
}
