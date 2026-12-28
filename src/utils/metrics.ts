import {
  collectDefaultMetrics,
  Counter,
  Gauge,
  Histogram,
  Registry,
} from "@prometheus-io/client"

export const metrics_register = new Registry()

collectDefaultMetrics({ register: metrics_register })

export const job_attempts_total = new Counter({
  name: "job_attempts_total",
  help: "Total number of notification job delivery attempts",
  labelNames: ["channel"] as const,
  registers: [metrics_register],
})

export const job_failures_total = new Counter({
  name: "job_failures_total",
  help: "Total number of failed notification job delivery attempts",
  labelNames: ["channel", "failure_type"] as const,
  registers: [metrics_register],
})

export const job_duration_seconds = new Histogram({
  name: "job_duration_seconds",
  help: "Duration of notification job delivery attempts in seconds",
  labelNames: ["channel", "status"] as const,
  buckets: [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [metrics_register],
})

export const queue_depth = new Gauge({
  name: "queue_depth",
  help: "Current number of jobs in each queue state",
  labelNames: ["channel", "state"] as const,
  registers: [metrics_register],
})
