export interface PaginatedItems<T> {
  items: T[]
  totalCount: number
  pageNumber?: number
  pageSize?: number
}

export function getNextPageParam<T extends PaginatedItems<unknown>>(
  lastPage: T,
  allPages: T[],
): number | undefined {
  const loaded = allPages.reduce((sum, page) => sum + page.items.length, 0)
  if (lastPage.items.length === 0) return undefined

  // Some endpoints return totalCount for the current response rather than
  // the complete filtered dataset. A full page is therefore the reliable
  // signal that another page may exist; an extra empty request is preferable
  // to hiding every result after the first page.
  const pageSize = lastPage.pageSize ?? lastPage.items.length
  if (lastPage.items.length < pageSize) return undefined
  if (lastPage.totalCount > loaded && lastPage.items.length > 0) return allPages.length + 1
  if (lastPage.totalCount <= loaded && lastPage.totalCount !== lastPage.items.length) return undefined
  return allPages.length + 1
}

// Presents an unpaged dropdown endpoint (one call, server-side ?search=) as
// the paged fetchPage InfiniteSearchSelect expects: everything on page 1, and
// a pageSize no result can fill, so getNextPageParam never asks for page 2.
export function dropdownAsPage<T>(fetchAll: (search: string) => Promise<T[]>) {
  return (page: number, _pageSize: number, search: string): Promise<PaginatedItems<T>> =>
    page > 1
      ? Promise.resolve({ items: [], totalCount: 0 })
      : fetchAll(search).then(items => ({ items, totalCount: items.length, pageNumber: 1, pageSize: Number.MAX_SAFE_INTEGER }))
}

export function flattenUniquePages<T>(
  pages: Array<{ items: T[] }>,
  getKey: (item: T) => string,
): T[] {
  const unique = new Map<string, T>()
  pages.forEach(page => page.items.forEach(item => unique.set(getKey(item), item)))
  return [...unique.values()]
}

const DEFAULT_BULK_PAGE_SIZE = 1000
const DEFAULT_MAX_BULK_PAGES = 10

/** Walks a paginated endpoint across pages when client-side filtering must see every row. */
export async function fetchAllPages<T>(
  fetchPage: (page: number, pageSize: number) => Promise<PaginatedItems<T>>,
  pageSize = DEFAULT_BULK_PAGE_SIZE,
  maxPages = DEFAULT_MAX_BULK_PAGES,
): Promise<T[]> {
  const first = await fetchPage(1, pageSize)
  const items = [...first.items]
  if (first.items.length < pageSize || items.length >= first.totalCount) return items
  let page = 2
  while (items.length < first.totalCount && page <= maxPages) {
    const res = await fetchPage(page, pageSize)
    if (res.items.length === 0) break
    items.push(...res.items)
    if (res.items.length < pageSize) break
    page += 1
  }
  return items
}
// "page=&pageSize=[&search=]" for a paged master list endpoint.
export function pageQuery(page: number, pageSize: number, search = ''): string {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
  if (search.trim()) params.set('search', search.trim())
  return params.toString()
}

// One page of a mock list (NEXT_PUBLIC_AUTH_MOCK), searched on `text`.
export function mockPage<T>(rows: T[], page: number, pageSize: number, search: string, text: (row: T) => string): PaginatedItems<T> {
  const q = search.trim().toLowerCase()
  const filtered = q ? rows.filter(r => text(r).toLowerCase().includes(q)) : rows
  const start = (page - 1) * pageSize
  return { items: filtered.slice(start, start + pageSize), totalCount: filtered.length, pageNumber: page, pageSize }
}
