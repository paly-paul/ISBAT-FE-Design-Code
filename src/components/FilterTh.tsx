'use client'
import { useState, useRef, useEffect, useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'

// Gap kept between the dropdown and the viewport edges.
const EDGE = 8

interface FilterThProps {
  label: string
  opts: string[]
  isOpen: boolean
  activeFilter: string[]
  onToggle: (e: React.MouseEvent) => void
  onSelect: (vals: string[]) => void
  onClear: () => void
  onClose: () => void
  // One value at a time (radio buttons, no Select All) — for binary/small
  // server-filtered enums that accept a single value per request.
  single?: boolean
}

export function FilterTh({ label, opts, isOpen, activeFilter, onToggle, onSelect, onClear, onClose, single }: FilterThProps) {
  const [search, setSearch]   = useState('')
  const [pending, setPending] = useState<string[]>([])
  const [pos, setPos]         = useState<{ top?: number; bottom?: number; left: number; minWidth: number; maxHeight?: number }>({ top: 0, left: 0, minWidth: 0 })
  const thRef = useRef<HTMLTableCellElement>(null)
  const dropRef = useRef<HTMLDivElement>(null)

  // Keeps the dropdown fully on screen — same placement as GuidColumnFilter.
  // A filter on the last column (e.g. Status) right-aligns to its header
  // instead of spilling off the right edge and hiding the OK button, and
  // one near the bottom opens upward or shrinks its option list.
  function updatePos() {
    if (!thRef.current) return
    const r = thRef.current.getBoundingClientRect()
    const minWidth = Math.max(r.width, 210)
    const dropW = Math.max(dropRef.current?.offsetWidth ?? minWidth, minWidth)
    const dropH = dropRef.current?.scrollHeight ?? 0
    const vw = window.innerWidth
    const vh = window.innerHeight

    let left = r.left
    if (left + dropW > vw - EDGE) left = Math.max(EDGE, Math.min(r.right, vw - EDGE) - dropW)

    const spaceBelow = vh - r.bottom - 4 - EDGE
    const spaceAbove = r.top - 4 - EDGE
    if (dropH > spaceBelow && spaceAbove > spaceBelow) {
      setPos({ bottom: vh - r.top + 4, left, minWidth, maxHeight: spaceAbove })
    } else {
      setPos({ top: r.bottom + 4, left, minWidth, maxHeight: spaceBelow })
    }
  }

  useEffect(() => {
    if (isOpen && thRef.current) {
      updatePos()
      setPending([...activeFilter])
    }
    if (!isOpen) setSearch('')
  }, [isOpen])

  // Second pass once the portal has rendered and dropRef can be measured.
  useLayoutEffect(() => {
    if (isOpen) updatePos()
  }, [isOpen, opts.length])

  useEffect(() => {
    if (!isOpen) return
    function onScroll() { requestAnimationFrame(updatePos) }
    const observer = new IntersectionObserver(
      ([entry]) => { if (!entry.isIntersecting) onClose() },
      { threshold: 0 }
    )
    if (thRef.current) observer.observe(thRef.current)
    document.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onScroll)
    return () => {
      document.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onScroll)
      observer.disconnect()
    }
  }, [isOpen, onClose])

  const meaningful = opts.filter(o => o && o !== '-' && o !== '—' && o.trim() !== '')

  const visible = search.trim()
    ? meaningful.filter(o => o.toLowerCase().includes(search.toLowerCase()))
    : meaningful

  const allVisibleChecked = visible.length > 0 && visible.every(o => pending.includes(o))

  function toggleOne(o: string) {
    if (single) { setPending([o]); return }
    setPending(prev => prev.includes(o) ? prev.filter(x => x !== o) : [...prev, o])
  }

  function toggleAll() {
    if (allVisibleChecked) {
      setPending(prev => prev.filter(o => !visible.includes(o)))
    } else {
      setPending(prev => [...new Set([...prev, ...visible])])
    }
  }

  function handleOk() {
    if (pending.length === 0) return
    onSelect(pending)
  }

  const isActive = activeFilter.length > 0

  return (
    <th ref={thRef} className={`filterable${isActive ? ' th-active' : ''}`} onClick={onToggle}>
      {label}
      <i className={`lni lni-funnel th-fi${activeFilter.length ? ' fil-on' : ''}`} onClick={onToggle} />

      {isOpen && createPortal(
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 9998 }} onClick={e => { e.stopPropagation(); onClose() }} />
          <div
            ref={dropRef}
            className="col-filter-drop"
            style={{
              position: 'fixed', top: pos.top, bottom: pos.bottom, left: pos.left, minWidth: pos.minWidth,
              maxWidth: `calc(100vw - ${EDGE * 2}px)`, maxHeight: pos.maxHeight,
              display: 'flex', flexDirection: 'column', zIndex: 9999, padding: 0,
            }}
            onClick={e => e.stopPropagation()}
          >
            <div className="col-filter-search">
              <input
                className="ctrl"
                style={{ fontSize: 12, height: 28, padding: '4px 8px' }}
                placeholder={`Search ${label}…`}
                value={search}
                onChange={e => setSearch(e.target.value)}
                autoFocus
              />
            </div>

            {!single && (
              <label className="col-filter-select-all">
                <input type="checkbox" checked={allVisibleChecked} onChange={toggleAll} />
                Select All
              </label>
            )}

            {/* Only the option list scrolls when height is capped — the
                search box and Reset/Cancel/OK footer always stay visible. */}
            <div className="col-filter-opts" style={{ flex: '1 1 auto', minHeight: 60, overflowY: 'auto' }}>
              {visible.map(o => (
                <label key={o} className={`col-filter-opt-row${pending.includes(o) ? ' fil-active' : ''}`}>
                  <input type={single ? 'radio' : 'checkbox'} name={single ? `col-filter-${label}` : undefined} checked={pending.includes(o)} onChange={() => toggleOne(o)} />
                  {o}
                </label>
              ))}
              {visible.length === 0 && (
                <div className="col-filter-no-match">No matches</div>
              )}
            </div>

            <div className="col-filter-footer">
              <button className="col-filter-btn col-filter-btn-reset" onClick={() => { setPending([]); onClear() }}>Reset</button>
              <div style={{ display: 'flex', gap: 4 }}>
                <button className="col-filter-btn col-filter-btn-cancel" onClick={onClose}>Cancel</button>
                <button
                  className="col-filter-btn col-filter-btn-ok"
                  disabled={pending.length === 0}
                  onClick={handleOk}
                >OK</button>
              </div>
            </div>
          </div>
        </>,
        document.body
      )}
    </th>
  )
}
