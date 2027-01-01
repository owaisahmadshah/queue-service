import { z } from "zod"

const envSchema = z.object({
  PORT: z.string().transform(Number).default(3000),
  REDIS_PORT: z.string().transform(Number).default(6379),
  POSTGRES_PORT: z.string().transform(Number).default(5432),
  REDIS_HOST: z.string(),
  POSTGRES_USER: z.string(),
  POSTGRES_PASSWORD: z.string(),
  POSTGRES_HOST: z.string(),
  POSTGRES_DATABASE: z.string(),
  ACCESS_TOKEN_SECRET: z.string(),
  REFRESH_TOKEN_SECRET: z.string(),
  NODE_ENV: z.string(),
  NODE_MAILER_USER: z.string(),
  NODE_MAILER_PASSWORD: z.string(),
  ENCRYPTION_KEY: z.string(),
  METRICS_PORT: z.string().transform(Number).default(9091),
  DELIVERY_LOG_RETENTION_DAYS: z.coerce.number().int().positive().default(30),
  OUTBOX_RETENTION_DAYS: z.coerce.number().int().positive().default(30),
  RETENTION_BATCH_SIZE: z.coerce.number().int().positive().default(1000),
  RETENTION_INTERVAL_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(24 * 60 * 60 * 1000), // 24h
  RESEND_API_URL: z.string().default("https://api.resend.com/emails"),
})

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  console.error("Invalid environment variables:", parsed.error.format())
  process.exit(1)
}

export const env = parsed.data
