'use client'
import { Fragment, useState, useRef, useEffect, useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'

// pinned: with serverFiltered, an option the page added itself ("All campuses",
// the current pick) rather than a server match, so it's still filtered by text.
type Opt = { value: string; label: string; selectedLabel?: string; disabled?: boolean; group?: string; pinned?: boolean }

interface SearchSelectProps {
  options: (string | Opt)[]
  value?: string
  onChange?: (val: string) => void
  onSearch?: (search: string) => void
  // The options are already the server's matches for the typed text, so list
  // them all. The server may match a field the label doesn't show (a reg no),
  // which filtering by label here would hide.
  serverFiltered?: boolean
  onOpenChange?: (open: boolean) => void
  placeholder?: string
  className?: string
  style?: React.CSSProperties
  disabled?: boolean
  isLoading?: boolean
  // Shown when there's nothing to list. Defaults to "No matches".
  emptyText?: string
  hasNextPage?: boolean
  isFetchingNextPage?: boolean
  onLoadMore?: () => void
}

// Moves focus to the field before/after `from` in tab order, skipping
// anything inside `from` (e.g. the clear "x") or inside `skip` (the open
// dropdown, which is portalled to the end of <body>).
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
function focusAdjacent(from: HTMLElement, backwards: boolean, skip: HTMLElement | null) {
  const all = Array.from(document.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(el =>
    el === from || (el.tabIndex >= 0 && el.offsetParent !== null && !from.contains(el) && !skip?.contains(el)))
  const i = all.indexOf(from)
  const next = i < 0 ? undefined : all[i + (backwards ? -1 : 1)]
  ;(next ?? from).focus()
}

function normalise(raw: (string | Opt)[]): Opt[] {
  const unique = new Map<string, Opt>()
  raw.forEach(o => {
    const option = typeof o === 'string' ? { value: o, label: o } : o
    if (!unique.has(option.value)) unique.set(option.value, option)
  })
  return [...unique.values()]
}

export function SearchSelect({
  options,
  value,
  onChange,
  onSearch,
  serverFiltered = false,
  onOpenChange,
  placeholder,
  className,
  style,
  disabled,
  isLoading = false,
  emptyText = 'No matches',
  hasNextPage = false,
  isFetchingNextPage = false,
  onLoadMore,
}: SearchSelectProps) {
  const normalised = normalise(options)

  const controlled = value !== undefined
  const [internal, setInternal] = useState<string>(() =>
    placeholder !== undefined ? '' : (normalised[0]?.value ?? '')
  )
  const [open, setOpen]     = useState(false)
  const [search, setSearch] = useState('')
  const [pos, setPos]       = useState<{ top?: number, bottom?: number, left: number, width: number, maxWidth: number, maxHeight: number }>({ top: 0, left: 0, width: 0, maxWidth: 360, maxHeight: 200 })

  const triggerRef = useRef<HTMLButtonElement>(null)
  const dropRef    = useRef<HTMLDivElement>(null)
  const inputRef   = useRef<HTMLInputElement>(null)
  const optsRef    = useRef<HTMLDivElement>(null)

  // With server-side search (onSearch) the options are only the current
  // search's results, and closing the dropdown resets the search — so an
  // option picked from a search drops out of `options` and the trigger fell
  // back to the placeholder. Remember the picked option to keep its label.
  const [picked, setPicked] = useState<Opt | null>(null)

  const current  = controlled ? value! : internal
  const selected = normalised.find(o => o.value === current) ?? (picked && picked.value === current ? picked : undefined)

  const searchTokens = search.trim().toLowerCase().split(/\s+/).filter(Boolean)
  // Nothing is pickable while a server search loads: Enter would otherwise
  // take a result of the previous search.
  const visible = serverFiltered && isLoading
    ? []
    : searchTokens.length > 0
    ? normalised.filter(o => {
        if (serverFiltered && !o.pinned) return true
        const labelLower = (o.label ?? '').toLowerCase()
        const valueLower = (o.value ?? '').toLowerCase()
        const groupLower = (o.group ?? '').toLowerCase()
        return searchTokens.every(token => labelLower.includes(token) || valueLower.includes(token) || groupLower.includes(token))
      })
    : normalised

  // Keyboard highlight: index into `visible`, moved with the arrow keys and
  // picked with Enter (or Tab, once the user has arrowed to it).
  const [hl, setHl] = useState(-1)
  const navigatedRef = useRef(false)

  function firstEnabled(list: Opt[]) {
    return list.findIndex(o => !o.disabled)
  }

  function moveHl(dir: 1 | -1) {
    navigatedRef.current = true
    setHl(prev => {
      let i = prev
      for (let step = 0; step < visible.length; step++) {
        const next = i + dir
        if (next < 0 || next >= visible.length) return prev
        i = next
        if (!visible[i].disabled) return i
      }
      return prev
    })
  }

  function handleOptionsScroll(e: React.UIEvent<HTMLDivElement>) {
    if (!hasNextPage || isFetchingNextPage || !onLoadMore) return
    const el = e.currentTarget
    if (el.scrollTop > 0 && el.scrollHeight - el.scrollTop - el.clientHeight < 48) onLoadMore()
  }

  function calcPos() {
    if (!triggerRef.current) return
    const r = triggerRef.current.getBoundingClientRect()
    const spaceBelow = window.innerHeight - r.bottom - 10
    const spaceAbove = r.top - 10
    // Grow past the trigger up to 360px, but never wider than the viewport
    // (less an 8px gutter each side) — on a phone a 360px popup anchored at
    // the trigger's left edge ran off the right of the screen.
    const maxWidth = Math.min(Math.max(r.width, 360), window.innerWidth - 16)
    const width = Math.min(r.width, maxWidth)

    if (spaceBelow < 200 && spaceAbove > spaceBelow) {
      setPos({
        bottom: window.innerHeight - r.top + 4,
        left: r.left,
        width,
        maxWidth,
        maxHeight: Math.min(spaceAbove - 40, 300) // -40 for search input
      })
    } else {
      setPos({
        top: r.bottom + 4,
        left: r.left,
        width,
        maxWidth,
        maxHeight: Math.min(spaceBelow - 40, 300)
      })
    }
  }

  // The popup's width is `max-content`, so whether it overflows the right
  // edge is only known once it has rendered: shift it left just enough to
  // fit. Runs before paint, so there's no visible jump.
  useLayoutEffect(() => {
    if (!open || !dropRef.current) return
    const overflow = dropRef.current.getBoundingClientRect().right - (window.innerWidth - 8)
    // Whole pixels only, and only when the shift actually moves it. A
    // sub-pixel overflow (layout rounding) would otherwise nudge `left` by a
    // fraction on every pass and re-run this effect until React gives up
    // ("Maximum update depth exceeded"); likewise once pinned at the margin.
    if (overflow >= 1) setPos(p => {
      const left = Math.max(8, Math.floor(p.left - Math.ceil(overflow)))
      return left === p.left ? p : { ...p, left }
    })
  }, [open, pos])

  function openDrop() {
    calcPos()
    // Start the highlight on the current value, else the first option.
    const currentIdx = normalised.findIndex(o => o.value === current && !o.disabled)
    setHl(currentIdx >= 0 ? currentIdx : firstEnabled(normalised))
    navigatedRef.current = false
    setOpen(true)
    onOpenChange?.(true)
  }

  function closeDrop() {
    setOpen(false)
    onOpenChange?.(false)
  }

  // Keep the highlighted option in view as the arrows move it. Scrolls only
  // the list itself, not the page or modal behind it.
  useEffect(() => {
    if (!open || hl < 0) return
    const container = optsRef.current
    const el = container?.querySelector<HTMLElement>(`[data-idx="${hl}"]`)
    if (!container || !el) return
    const c = container.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    if (r.top < c.top) container.scrollTop -= c.top - r.top
    else if (r.bottom > c.bottom) container.scrollTop += r.bottom - c.bottom
  }, [hl, open])

  useEffect(() => {
    if (open) {
      inputRef.current?.focus()
    } else {
      setSearch('')
      onSearch?.('')
    }
  }, [open, onSearch])

  // Long option lists (e.g. DatePicker's year picker — 111 entries) always
  // rendered starting from the top on open, with no indication the currently
  // selected value was buried well below the fold — nothing scrolled to it.
  // Center the active option in the scrollable list as soon as the dropdown
  // (re)opens, scoped to the list's own scrollTop rather than
  // Element.scrollIntoView so it can't drag the page/modal underneath along
  // with it (the portal is position: fixed, but scrollIntoView still walks
  // every scrollable ancestor up the DOM, not just this list).
  useEffect(() => {
    if (!open) return
    const container = optsRef.current
    const activeEl = container?.querySelector<HTMLElement>('.fil-active')
    if (!container || !activeEl) return
    container.scrollTop = activeEl.offsetTop - container.clientHeight / 2 + activeEl.clientHeight / 2
  }, [open])

  useEffect(() => {
    if (!open) return
    function handle(e: MouseEvent) {
      const t = e.target as Node
        if (!triggerRef.current?.contains(t) && !dropRef.current?.contains(t)) {
          setOpen(false)
          onOpenChange?.(false)
        }
    }
    function updatePos() {
      calcPos()
    }
    function onScroll() { requestAnimationFrame(updatePos) }
    const observer = new IntersectionObserver(
      ([entry]) => { if (!entry.isIntersecting) setOpen(false) },
      { threshold: 0 }
    )
    if (triggerRef.current) observer.observe(triggerRef.current)
    document.addEventListener('mousedown', handle)
    document.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('mousedown', handle)
      document.removeEventListener('scroll', onScroll, true)
      observer.disconnect()
    }
  }, [open, onOpenChange])

  // Picking returns focus to the field, so the next Tab moves on to the
  // following field instead of starting over from the top of the page.
  function select(val: string, refocus = true) {
    setPicked(normalised.find(o => o.value === val) ?? null)
    if (controlled) onChange?.(val)
    else { setInternal(val); onChange?.(val) }
    closeDrop()
    if (refocus) triggerRef.current?.focus()
  }

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') { e.preventDefault(); moveHl(1); return }
    if (e.key === 'ArrowUp') { e.preventDefault(); moveHl(-1); return }
    if (e.key === 'Escape') { closeDrop(); triggerRef.current?.focus(); return }
    if (e.key === 'Enter') {
      e.preventDefault()
      const target = visible[hl] && !visible[hl].disabled ? visible[hl] : visible.find(o => !o.disabled)
      if (target) select(target.value)
      return
    }
    // The open list lives at the end of <body>, so a plain Tab would leave
    // the form. Close it and move to the next (or previous) field instead,
    // keeping an option the user arrowed to.
    if (e.key === 'Tab') {
      e.preventDefault()
      const target = navigatedRef.current ? visible[hl] : undefined
      if (target && !target.disabled) select(target.value, false)
      else closeDrop()
      if (triggerRef.current) focusAdjacent(triggerRef.current, e.shiftKey, dropRef.current)
    }
  }

  function clear() {
    if (controlled) onChange?.('')
    else { setInternal(''); onChange?.('') }
    setOpen(false)
    onOpenChange?.(false)
  }

  const displayLabel = selected?.selectedLabel ?? selected?.label ?? placeholder ?? (normalised[0]?.selectedLabel ?? normalised[0]?.label ?? '')
  const isEmpty      = !selected && placeholder !== undefined
  // Only a field built with a placeholder has a real "unselected" state to
  // clear back to — an uncontrolled select with no placeholder always
  // defaults to its first option (see `internal`'s initial state above), so
  // clearing it would have nowhere meaningful to land.
  const clearable = !!selected && placeholder !== undefined

  return (
    <div style={{ position: 'relative', ...style }} className={className}>
      <button
        ref={triggerRef}
        type="button"
        className="ctrl ss-trigger"
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openDrop())}
        onKeyDown={e => {
          // Up / Down on the closed field opens the list, like a native select.
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); openDrop() }
        }}
      >
        <span className={`ss-label${isEmpty ? ' ss-placeholder' : ''}`} title={selected?.label ?? (displayLabel || undefined)}>{displayLabel}</span>
        {clearable && (
          <span
            role="button"
            tabIndex={0}
            className="ss-clear"
            title="Clear selection"
            aria-label="Clear selection"
            onClick={e => { e.stopPropagation(); clear() }}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); clear() }
            }}
          >
            <i className="lni lni-close" />
          </span>
        )}
        <i
          className="lni lni-chevron-down ss-chevron"
          style={{ transform: open ? 'rotate(180deg)' : undefined }}
        />
      </button>

      {open && typeof window !== 'undefined' && createPortal(
        <div
          ref={dropRef}
          className="ss-drop"
          // Never shrink narrower than the trigger, but let long option
          // labels (e.g. full programme names) grow the popup past it up to
          // a sane cap instead of hard-clipping — a fixed `width: pos.width`
          // here plus `.ss-drop`'s `overflow: hidden` was silently cutting
          // "Diploma in Networking" off mid-word rather than wrapping or
          // ellipsizing it.
          style={{ position: 'fixed', top: pos.top, bottom: pos.bottom, left: pos.left, minWidth: pos.width, width: 'max-content', maxWidth: pos.maxWidth, zIndex: 9999 }}
        >
          <div className="ss-search">
            <input
              ref={inputRef}
              className="ctrl"
              style={{ fontSize: 12, height: 28, padding: '4px 8px' }}
              placeholder="Search…"
              value={search}
              onChange={e => {
                const val = e.target.value
                setSearch(val)
                onSearch?.(val)
                // New matches: highlight the first one again.
                setHl(0)
                navigatedRef.current = false
              }}
              onKeyDown={handleSearchKeyDown}
              onClick={e => e.stopPropagation()}
            />
          </div>
          <div className="ss-opts" ref={optsRef} style={{ maxHeight: pos.maxHeight }} onScroll={handleOptionsScroll}>
            {isLoading
              ? <div className="ss-no-match"><i className="lni lni-spinner-arrow" /> Loading results…</div>
              : visible.length === 0
              ? <div className="ss-no-match">{emptyText}</div>
              : visible.map((o, i) => {
                  const showGroup = !!o.group && o.group !== visible[i - 1]?.group
                  return (
                    <Fragment key={o.value}>
                      {showGroup && (
                        <div
                          role="presentation"
                          style={{
                            padding: '6px 10px 4px',
                            fontSize: 10.5,
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em',
                            color: 'var(--g500)',
                            background: 'var(--g50)',
                            borderTop: i > 0 ? '1px solid var(--g100)' : undefined,
                            borderBottom: '1px solid var(--g100)',
                            pointerEvents: 'none',
                            userSelect: 'none',
                          }}
                        >
                          {o.group}
                        </div>
                      )}
                      <div
                        data-idx={i}
                        className={`col-filter-opt${current === o.value ? ' fil-active' : ''}${o.disabled ? ' fil-disabled' : ''}${i === hl ? ' ss-hl' : ''}`}
                        onClick={() => { if (!o.disabled) select(o.value) }}
                        aria-disabled={o.disabled}
                        title={o.label}
                      >
                        {o.label}
                      </div>
                    </Fragment>
                  )
                })
            }
          </div>
          {isFetchingNextPage && (
            <div className="ss-no-match" style={{ borderTop: '1px solid var(--g100)', background: 'var(--g50)' }}>
              Loading more…
            </div>
          )}
        </div>,
        document.body
      )}
    </div>
  )
}
