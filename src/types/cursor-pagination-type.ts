export interface CursorPaginatedResponse<T, U = string> {
  data: T[]
  next_cursor: U | null
  has_more: boolean
}
