import { vi } from "vitest"

import type { NotificationJobRepository } from "../../repositories/notification-job-repository.js"
import type { DeliveryLogsRepository } from "../../repositories/delivery-logs-repository.js"
import type { DeadLetterLogsRepository } from "../../repositories/dead-letter-logs-repository.js"
import type { UserRepository } from "../../repositories/user-repository.js"
import type { ApiKeyRepository } from "../../repositories/api-key-repository.js"
import type { OutboxRepository } from "../../repositories/outbox-jobs-repository.js"
import type { EmailProviderRepository } from "../../repositories/email-provider-repository.js"

export const make_notification_job_repository =
  (): Partial<NotificationJobRepository> => ({
    find_by_idempotency: vi.fn(),
    create: vi.fn(),
    update_status: vi.fn(),
    increment_attempts: vi.fn(),
    get_by_id: vi.fn(),
    get_by_id_for_user: vi.fn(),
    get_by_idempotency: vi.fn(),
    get_paginated_jobs_by_user_id: vi.fn(),
    delete_job: vi.fn(),
    get_stats: vi.fn(),
    cancel_if_not_processing: vi.fn(),
    claim_for_processing: vi.fn(),
  })

export const make_outbox_repository = (): Partial<OutboxRepository> => ({
  create: vi.fn(),
  claim_pending: vi.fn(),
  mark_processed: vi.fn(),
  delete_processed_older_than: vi.fn(),
})

export const make_delivery_logs_repository =
  (): Partial<DeliveryLogsRepository> => ({
    create: vi.fn(),
    get_logs_by_job_id: vi.fn(),
    get_log_by_id: vi.fn(),
    delete_logs_by_job_id: vi.fn(),
  })

export const make_dead_letter_logs_repository =
  (): Partial<DeadLetterLogsRepository> => ({
    create: vi.fn(),
    get_logs_by_original_job_id: vi.fn(),
    get_all_logs: vi.fn(),
    get_log_by_id: vi.fn(),
    delete_logs_by_id: vi.fn(),
    delete_log_by_id: vi.fn(),
  })

export const make_user_repository = (): Partial<UserRepository> => ({
  create: vi.fn(),
  update_refresh_token: vi.fn(),
  update_password: vi.fn(),
  update_verification_status: vi.fn(),
  find_by_email: vi.fn(),
  find_by_id: vi.fn(),
  delete_user: vi.fn(),
})

export const make_api_key_repository = (): Partial<ApiKeyRepository> => ({
  create: vi.fn(),
  revoke_key: vi.fn(),
  get_keys_for_user: vi.fn(),
  find_by_hash: vi.fn(),
  update_last_used: vi.fn(),
})

export const make_email_provider_repository =
  (): Partial<EmailProviderRepository> => ({
    create: vi.fn(),
    delete: vi.fn(),
    find_default_by_user_id: vi.fn(),
    unset_default: vi.fn(),
    list_by_user_id: vi.fn(),
    set_default: vi.fn(),
  })
