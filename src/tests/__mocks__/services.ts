import { vi } from "vitest"

import type { NotificationJobService } from "../../services/notification-job-service.js"
import type { DeliveryLogsService } from "../../services/delivery-logs-service.js"
import type { DeadLetterLogsService } from "../../services/dead-letter-logs-service.js"
import type { CryptoService } from "../../services/crypto-service.js"
import type { NotificationQueue } from "../../queues/notification-queue.js"

export const make_notification_job_service =
  (): Partial<NotificationJobService> => ({
    create: vi.fn(),
    update_status: vi.fn(),
    increment_attempts: vi.fn(),
    get_by_id: vi.fn(),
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
})

export const make_notification_queue = (): Partial<NotificationQueue> => ({
  add_email_job: vi.fn(),
  add_webhook_job: vi.fn(),
  remove_email_job: vi.fn(),
  remove_webhook_job: vi.fn(),
  instances: vi.fn(),
})
