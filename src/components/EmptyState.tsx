'use client'

interface EmptyStateProps {
  colSpan: number
  title?: string
  subtitle?: string
  hasFilters?: boolean
  onClearFilters?: () => void
}

// A list request failed: say so, instead of showing the empty "no records"
// state. Same look as the inline error rows on other list pages. Retry only
// runs when the user clicks it — nothing re-sends on its own.
export function TableErrorState({ colSpan, title, error, onRetry }: { colSpan: number; title: string; error?: unknown; onRetry?: () => void }) {
  const detail = (error as Error | null | undefined)?.message
  return (
    <tr>
      <td colSpan={colSpan} className="tbl-empty-cell">
        <div className="tbl-empty-inner" role="alert">
          <div className="tbl-empty-icon-wrap"><i className="lni lni-warning" /></div>
          <div className="tbl-empty-title">{title}</div>
          {detail && <div className="tbl-empty-sub">{detail}</div>}
          {onRetry && (
            <button className="btn btn-neu btn-sm" onClick={onRetry}>
              <i className="lni lni-reload" /> Retry
            </button>
          )}
        </div>
      </td>
    </tr>
  )
}

export function EmptyState({ colSpan, title, subtitle, hasFilters = false, onClearFilters }: EmptyStateProps) {
  const defaultTitle    = hasFilters ? 'No results found'    : 'No data yet'
  const defaultSubtitle = hasFilters
    ? 'No records match the active filters. Try adjusting or clearing them.'
    : 'There are no records to display at the moment.'

  return (
    <tr>
      <td colSpan={colSpan} className="tbl-empty-cell">
        <div className="tbl-empty-inner">
          <div className={`tbl-empty-icon-wrap${hasFilters ? ' filtered' : ''}`}>
            <i className={`lni lni-${hasFilters ? 'search' : 'inbox'}`} />
          </div>
          <div className="tbl-empty-title">{title ?? defaultTitle}</div>
          <div className="tbl-empty-sub">{subtitle ?? defaultSubtitle}</div>
          {hasFilters && onClearFilters && (
            <button className="btn btn-neu btn-sm" onClick={onClearFilters}>
              <i className="lni lni-close" /> Clear filters
            </button>
          )}
        </div>
      </td>
    </tr>
  )
}
