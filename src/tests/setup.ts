import "reflect-metadata"
import { config } from "dotenv"
import { vi } from "vitest"

config({ path: ".env.test" })
delete process.env.RESEND_API_URL

vi.mock("../config/redis.js", () => ({
  redis_connection: {
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
    quit: vi.fn(),
  },
}))
