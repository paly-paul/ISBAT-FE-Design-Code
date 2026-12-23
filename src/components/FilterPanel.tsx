'use client'
import { ReactNode, useEffect, useRef } from 'react'

// Toolbar + floating filter panel, the same look as Results & Moderation
// (/assessment/moderation): a "Filters" button with a count of active
// filters, and a panel that opens over the content below it.
//
// Clicking outside closes the panel without clearing anything — the fields
// keep their values. Clicks inside dropdowns and calendars rendered through
// a portal (SearchSelect / MultiSelect `.ss-drop`, DatePicker
// `.date-picker-popover`, TimePicker `.pk-pop`) or inside a modal don't count as outside.

interface FilterPanelProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  // Number of filters currently applied — shown as a badge on the button.
  activeCount?: number
  // Left side of the toolbar (search box, recap chips, hint text…).
  leading?: ReactNode
  // The filter fields.
  children: ReactNode
  // Panel buttons (Reset / Apply…), right-aligned under the fields.
  footer?: ReactNode
}

const PORTAL_SELECTORS = '.ss-drop, .date-picker-popover, .pk-pop, .modal-overlay, .modal, .drawer-overlay'

export function FilterPanel({ open, onOpenChange, activeCount = 0, leading, children, footer }: FilterPanelProps) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function handleMouseDown(e: MouseEvent) {
      const target = e.target as Element | null
      if (!target || target.closest(PORTAL_SELECTORS)) return
      if (ref.current && !ref.current.contains(target)) onOpenChange(false)
    }
    document.addEventListener('mousedown', handleMouseDown)
    return () => document.removeEventListener('mousedown', handleMouseDown)
  }, [open, onOpenChange])

  const highlighted = open || activeCount > 0

  return (
    <div ref={ref} className="relative z-30 mb-3 shrink-0">
      <div className="card shadow-xs border border-slate-200 rounded-xl bg-white p-3 sm:p-4 flex flex-wrap items-center gap-2.5" style={{ marginBottom: 0 }}>
        <div className="flex-1 min-w-0">{leading}</div>
        <button
          type="button"
          className={`btn btn-sm flex items-center gap-2 font-medium transition-all ${highlighted ? 'bg-b50 font-semibold shadow-xs' : 'bg-white hover:bg-b50/60'}`}
          style={{ borderColor: 'var(--b600)', borderWidth: '1.5px', borderStyle: 'solid', color: 'var(--b600)' }}
          onClick={() => onOpenChange(!open)}
          aria-expanded={open}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M4 6h16M7 12h10M10 18h4" />
          </svg>
          <span>Filters</span>
          {activeCount > 0 && (
            <span
              className="inline-flex items-center justify-center text-white rounded-full text-[11px] min-w-[18px] h-[18px] px-1 font-bold"
              style={{ background: 'var(--b600)' }}
            >
              {activeCount}
            </span>
          )}
        </button>
      </div>

      {open && (
        <div className="absolute left-0 right-0 top-full mt-2 z-50 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 shadow-[0_16px_40px_rgba(16,24,40,0.16)]">
          {children}
          {footer && (
            <div className="flex flex-wrap items-center justify-end gap-2 pt-3 mt-4 border-t border-slate-200/70">
              {footer}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
