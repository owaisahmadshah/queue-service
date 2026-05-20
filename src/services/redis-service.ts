import { injectable } from "tsyringe"
import { Redis } from "ioredis"

import { redis_connection } from "../config/redis.js"
import { CACHE_TTL, REDIS_KEYS } from "../config/constants.js"

@injectable()
export class RedisService {
  public redis: Redis

  constructor() {
    this.redis = redis_connection
  }

  public async set_otp(email: string, otp: string, expire_seconds?: number) {
    const key = REDIS_KEYS.otp(email)
    const FIVE_MINUTES_IN_SECONDS =
      expire_seconds || CACHE_TTL.OTP_DEFAULT_SECONDS

    await this.redis.set(key, otp, "EX", FIVE_MINUTES_IN_SECONDS)
  }

  public async verify_otp(email: string, input_otp: string): Promise<boolean> {
    const key = REDIS_KEYS.otp(email)
    const stored_otp = await this.redis.get(key)

    if (!stored_otp) {
      return false
    }

    if (stored_otp !== input_otp) {
      return false
    }

    await this.redis.del(key)

    return true
  }
}
