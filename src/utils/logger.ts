import { createLogger, format, transports } from "winston"

const is_prod = process.env.NODE_ENV === "production"

const dev_format = format.combine(
  format.colorize(),
  format.timestamp({ format: "HH:mm:ss" }),
  format.errors({ stack: true }),
  format.printf(({ level, message, timestamp, ...meta }) => {
    const extra = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : ""
    return `${timestamp} ${level}: ${message}${extra}`
  })
)

const prod_format = format.combine(
  format.timestamp(),
  format.errors({ stack: true }),
  format.json()
)

export const logger = createLogger({
  level: process.env.LOG_LEVEL ?? (is_prod ? "info" : "debug"),
  defaultMeta: {
    service: process.env.SERVICE_NAME ?? "queue-service",
  },
  format: is_prod ? prod_format : dev_format,
  transports: [new transports.Console()],
})

export default logger
