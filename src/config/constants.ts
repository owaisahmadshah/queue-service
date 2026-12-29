export const REFESH_TOKEN_EXPIRY = "14d"
export const ACCESS_TOKEN_EXPIRY = "1h"
export const DEF_MAX_ATTEMPTS = 3

export const REDIS_KEYS = {
  otp: (email: string) => `otp:email:${email}`,
  otp_attempts: (email: string) => `otp:attempts:${email}`,
  rl_api: (api_key_id: string) => `rl:api_key:${api_key_id}`,
  rl_user: (user_id: string) => `rl:user:${user_id}`,
  rl_anon: (ip: string) => `rl:anon:${ip}`,
} as const

export const CACHE_TTL = {
  OTP_DEFAULT_SECONDS: 300,
} as const

export const RL_LIMITS = {
  ANONYMOUS: { capacity: 20, refill_rate: 1 },
  AUTHENTICATED: { capacity: 100, refill_rate: 5 },
  API_KEY: { capacity: 1000, refill_rate: 20 },
} as const

export const WEBHOOK_DEF_TIMEOUT = 5000
