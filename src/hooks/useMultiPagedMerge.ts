export const MULTI_QUERY_CHUNK = 50

export function multiFetchSize(page: number, pageSize: number): number {
  const needed = Math.max(1, page) * Math.max(1, pageSize)
  return Math.ceil(needed / MULTI_QUERY_CHUNK) * MULTI_QUERY_CHUNK
}

// Merges paged results fetched across disjoint single-value server filters
// until the backend supports repeated query-string values natively.
export function mergePagedResults<TData, TItem>({
  results,
  enabled,
  page,
  pageSize,
  getItems,
  getTotalCount,
  sort,
}: {
  results: Array<{ data?: TData; isError: boolean; isFetching: boolean; error?: unknown }>
  enabled: boolean
  page: number
  pageSize: number
  getItems: (d: TData) => TItem[]
  getTotalCount: (d: TData) => number
  sort?: (a: TItem, b: TItem) => number
}) {
  const ready = enabled && results.length > 0 && results.every(r => r.data !== undefined)
  let merged: TItem[] = ready ? results.flatMap(r => getItems(r.data as TData)) : []
  if (ready && sort) merged = [...merged].sort(sort)

  const start = Math.max(0, (page - 1) * pageSize)
  const items = merged.slice(start, start + pageSize)
  const totalCount = results.reduce((sum, r) => sum + (r.data ? getTotalCount(r.data) : 0), 0)
  const firstError = results.find(r => r.isError)?.error ?? null
  const isError = Boolean(firstError)

  return {
    items,
    totalCount,
    isLoading: enabled && !isError && !ready,
    isFetching: results.some(r => r.isFetching),
    isError,
    error: firstError,
  }
}
