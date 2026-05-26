import { vi } from "vitest"

export const mock_tx = {
  query: vi.fn().mockResolvedValue({}),
  release: vi.fn(),
}

export const pool = {
  query: vi.fn(),
  connect: vi.fn().mockResolvedValue(mock_tx),
  end: vi.fn(),
}
