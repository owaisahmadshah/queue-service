export interface CursorPaginatedResponse<T> {
  data: T[]
  next_cursor: string | null
  has_more: boolean
}
