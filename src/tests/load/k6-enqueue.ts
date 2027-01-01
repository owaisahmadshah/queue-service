import http from "k6/http"

import type { CreateNotificationJob } from "../../types/notification-job-type.js"
import type {
  EmailJobPayload,
  WebhookJobPayload,
} from "../../types/payload-type.js"

export const options = {
  iterations: 10,
}

const apiKeys: string[] = JSON.parse(open("./keys.json"))

function genRandNum(min: number, max: number) {
  const minCeiled = Math.ceil(min)
  const maxFloored = Math.floor(max)
  return Math.floor(Math.random() * (maxFloored - minCeiled + 1)) + minCeiled
}

const genRandJob = (): CreateNotificationJob => {
  const channels = ["email", "webhook"] as const
  const channel = channels[genRandNum(0, channels.length - 1)]!
  const unique_id = crypto.randomUUID()
  const timestamp = new Date().toISOString()

  const payload: EmailJobPayload | WebhookJobPayload =
    channel === "email"
      ? {
          to: `user-${unique_id}@example.com`,
          subject: `Load test email ${unique_id}`,
          html: `<p>Job ${unique_id} sent at ${timestamp}</p>`,
        }
      : {
          url: "http://127.0.0.1:7070/sink",
          method: "POST",
          data: {
            event: "notification.sent",
            job_id: unique_id,
            timestamp,
            body: { run_id: unique_id, message: "load test" },
          },
        }

  return {
    channel,
    payload,
    priority: genRandNum(0, 5),
    status: "pending",
    idempotency_key: `loadtest-${unique_id}`,
    max_attempts: 3,
  }
}

export default function () {
  const URL = "http://127.0.0.1:3030/api/v1/notification-jobs/notify"
  const job = genRandJob()
  const apiKey = apiKeys[(__VU - 1) % apiKeys.length]

  http.post(URL, JSON.stringify(job), {
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey as string,
    },
  })
}
