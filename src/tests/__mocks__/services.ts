import { vi } from "vitest"

import type { NotificationJobService } from "../../services/notification-job-service.js"
import type { DeliveryLogsService } from "../../services/delivery-logs-service.js"
import type { DeadLetterLogsService } from "../../services/dead-letter-logs-service.js"
import type { CryptoService } from "../../services/crypto-service.js"
import type { NotificationQueue } from "../../queues/notification-queue.js"
import type { UserService } from "../../services/user-service.js"
import { TokenService } from "../../services/token-service.js"
import type { RedisService } from "../../services/redis-service.js"
import type { ApiKeyService } from "../../services/api-key-service.js"
import type { WebhookService } from "../../services/webhook-service.js"
import type { EmailService } from "../../services/email-service.js"
import type { EmailProviderService } from "../../services/email-provider-service.js"

export const make_notification_job_service =
  (): Partial<NotificationJobService> => ({
    create: vi.fn(),
    update_status: vi.fn(),
    increment_attempts: vi.fn(),
    claim_for_processing: vi.fn(),
    get_by_id: vi.fn(),
    get_by_id_for_user: vi.fn(),
    get_by_idempotency: vi.fn(),
    get_paginated_jobs_by_user_id: vi.fn(),
    delete_job: vi.fn(),
    get_stats: vi.fn(),
  })

export const make_delivery_logs_service = (): Partial<DeliveryLogsService> => ({
  create_log: vi.fn(),
  get_logs_by_job_id: vi.fn(),
  get_log_by_id: vi.fn(),
  delete_logs_by_job_id: vi.fn(),
})

export const make_dead_letter_logs_service =
  (): Partial<DeadLetterLogsService> => ({
    move_to_dead_letter_log: vi.fn(),
    get_logs_by_original_job_id: vi.fn(),
    get_all_logs: vi.fn(),
    get_log_by_id: vi.fn(),
    delete_log_by_job_id: vi.fn(),
    delete_logs_by_job_id: vi.fn(),
    replay_dead_letter: vi.fn(),
  })

export const make_crypto_service = (): Partial<CryptoService> => ({
  gen_idempotency_key_fingerprint: vi.fn(),
  hash_password: vi.fn(),
  compare_passwords: vi.fn(),
  generate_api_key: vi.fn(),
  hash_api_key: vi.fn(),
  gen_numeric_otp: vi.fn(),
  encrypt: vi.fn(),
  decrypt: vi.fn(),
})

export const make_notification_queue = (): Partial<NotificationQueue> => ({
  add_email_job: vi.fn(),
  add_webhook_job: vi.fn(),
  remove_email_job: vi.fn(),
  remove_webhook_job: vi.fn(),
  instances: vi.fn(),
})

export const make_user_service = (): Partial<UserService> => ({
  create_user: vi.fn(),
  sign_in: vi.fn(),
  update_password: vi.fn(),
  verify_otp: vi.fn(),
  resend_verification_otp: vi.fn(),
  forgot_password: vi.fn(),
  reset_password: vi.fn(),
  get_user: vi.fn(),
  delete_account: vi.fn(),
})

export const make_token_service = (): Partial<TokenService> => ({
  gen_access_token: vi.fn(),
  gen_refresh_token: vi.fn(),
})

export const make_redis_service = (): Partial<RedisService> => ({
  set_otp: vi.fn(),
  verify_otp: vi.fn(),
})

export const make_api_key_service = (): Partial<ApiKeyService> => ({
  create: vi.fn(),
  get_user_keys: vi.fn(),
  revoke_key: vi.fn(),
  validate: vi.fn(),
})

export const make_webhook_service = (): Partial<WebhookService> => ({
  send_webhook: vi.fn(),
})

export const make_email_service = (): Partial<EmailService> => ({
  send_email: vi.fn(),
})

export const make_email_provider_service =
  (): Partial<EmailProviderService> => ({
    create: vi.fn(),
    delete: vi.fn(),
    find_default_by_user_id: vi.fn(),
    list_by_user_id: vi.fn(),
    set_default: vi.fn(),
  })
