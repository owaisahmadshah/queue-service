import { inject, injectable } from "tsyringe"
import { Redis } from "ioredis"
import type { Request, Response, NextFunction } from "express"

import { ApiError } from "../utils/api-error.js"
import { REDIS_KEYS, RL_LIMITS } from "../config/constants.js"

interface RateLimitConfig {
  capacity: number // max tokens in the bucket
  refill_rate: number // tokens added per second
}

@injectable()
export class RateLimiterMiddleware {
  constructor(@inject("RedisClient") private redis: Redis) {}

  rate_limiter = async (req: Request, _: Response, next: NextFunction) => {
    try {
      let redis_key: string | null = null
      let config: RateLimitConfig = RL_LIMITS.ANONYMOUS

      const api_key = req.headers["x-api-key"] as string

      if (api_key) {
        redis_key = REDIS_KEYS.rl_api(api_key)
        config = RL_LIMITS.API_KEY
      } else if (req.user && req.user.id) {
        redis_key = REDIS_KEYS.rl_user(req.user.id)
        config = RL_LIMITS.AUTHENTICATED
      } else {
        const ip = req.ip || req.socket.remoteAddress || "unknown"
        redis_key = REDIS_KEYS.rl_anon(ip)
        config = RL_LIMITS.ANONYMOUS
      }

      const limited = await this.is_rated_limited(redis_key, config)

      if (limited) {
        return next(new ApiError(429, "Too Many Requests"))
      }

      next()
    } catch (error) {
      next(error)
    }
  }

  async is_rated_limited(
    key: string,
    config: RateLimitConfig
  ): Promise<boolean> {
    const { capacity, refill_rate } = config
    const now = Math.floor(Date.now() / 1000) // current time in seconds

    // This Lua script fetches bucket state, refines token count based on elapsed time,
    // and consumes a token if available—all in one atomic round-trip.
    const lua_script = `
    local bucket = redis.call('hmget', KEYS[1], 'tokens', 'last_refill')
    local tokens = tonumber(bucket[1])
    local last_refill = tonumber(bucket[2])

    local capacity = tonumber(ARGV[1])
    local refill_rate = tonumber(ARGV[2])
    local now = tonumber(ARGV[3])

    if tokens == nil then
      tokens = capacity
      last_refill = now
    else
      local elapsed = now - last_refill
      if elapsed > 0 then
        tokens = math.min(capacity, tokens + (elapsed * refill_rate))
        last_refill = now
      end
    end

    if tokens >= 1 then
      tokens = tokens - 1
      redis.call('hmset', KEYS[1], 'tokens', tokens, 'last_refill', last_refill)
      redis.call('expire', KEYS[1], 3600) -- Clean up idle buckets after 1 hour
      return 0 -- Not limited
    else
      return 1 -- Limited
    end
  `

    const result = await this.redis.eval(
      lua_script,
      1,
      key,
      capacity.toString(),
      refill_rate.toString(),
      now.toString()
    )
    return result === 1
  }
}
