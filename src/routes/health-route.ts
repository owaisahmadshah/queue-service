import { Router, type Request, type Response } from "express"
import { ping_postgres } from "../db/pool.js"
import { redis_connection } from "../config/redis.js"

const router = Router()

router.get("/live", (_req: Request, res: Response) =>
  res.status(200).send("OK")
)

router.get("/ready", async (_req: Request, res: Response) => {
  try {
    await Promise.all([ping_postgres(), redis_connection.ping()])
    res.status(200).json({ status: "ready" })
  } catch {
    res.status(503).json({ status: "not_ready" })
  }
})

export { router as health_router }
