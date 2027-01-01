import http from "k6/http"
import { check } from "k6"

import type { CreateNotificationJob } from "../../types/notification-job-type.js"
import type {
  EmailJobPayload,
  WebhookJobPayload,
} from "../../types/payload-type.js"

const NOTIFY_URL =
  __ENV.NOTIFY_URL ?? "http://127.0.0.1:3031/api/v1/notification-jobs/notify"
const SINK_URL = __ENV.SINK_URL ?? "http://127.0.0.1:7070/sink"

const api_keys: string[] = JSON.parse(open("./keys.json"))

if (api_keys.length === 0) {
  throw new Error("keys.json is empty — run seed-loadtest.ts first")
}

export const options = {
  stages: [
    { duration: "30s", target: 20 }, // ramp up
    { duration: "1m", target: 20 }, // steady state
    { duration: "30s", target: 0 }, // ramp down
  ],
  thresholds: {
    http_req_duration: ["p(95)<500"],
    http_req_failed: ["rate<0.01"],
    checks: ["rate>0.99"],
  },
}

function gen_rand_num(min: number, max: number): number {
  const min_ceiled = Math.ceil(min)
  const max_floored = Math.floor(max)
  return Math.floor(Math.random() * (max_floored - min_ceiled + 1)) + min_ceiled
}

function gen_rand_job(): CreateNotificationJob {
  const channels = ["email", "webhook"] as const
  const channel = channels[gen_rand_num(0, channels.length - 1)]!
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
          url: SINK_URL,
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
    priority: gen_rand_num(0, 5),
    status: "pending",
    idempotency_key: `loadtest-${unique_id}`,
    max_attempts: 3,
  }
}

export default function () {
  const job = gen_rand_job()
  const api_key = api_keys[(__VU - 1) % api_keys.length]!

  const res = http.post(NOTIFY_URL, JSON.stringify(job), {
    headers: {
      "Content-Type": "application/json",
      "x-api-key": api_key,
    },
  })

  check(res, {
    "status is 201": (r) => r.status === 201,
  })
}
