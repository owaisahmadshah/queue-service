import "reflect-metadata"
import { config } from "dotenv"
import { vi } from "vitest"

config({ path: ".env.test" })

vi.mock("../config/redis.js", () => ({
  redis_connection: {
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
    quit: vi.fn(),
  },
}))
