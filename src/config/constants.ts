export const REFESH_TOKEN_EXPIRY = "14d"
export const ACCESS_TOKEN_EXPIRY = "1h"
export const DEF_MAX_ATTEMPTS = 3

export const REDIS_KEYS = {
  otp: (email: string) => `otp:email:${email}`,
  otp_attempts: (email: string) => `otp:attempts:${email}`,
} as const

export const CACHE_TTL = {
  OTP_DEFAULT_SECONDS: 300,
} as const
