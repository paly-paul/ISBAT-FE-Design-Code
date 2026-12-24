'use client'
import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { closePageHelp, pageHelpOpener, togglePageHelp, usePageHelpOpen } from '@/lib/pageHelp'
import { useMenu, type MenuNode } from '@/hooks/users/useMenu'
import { canonicalPath } from '@/lib/menuRoutes'
import helpFiles from '@/help/manifest.json'

// Page help from the ISMIS docs (erp-docs/ismis-docs), copied into
// public/help/<module>/<section>/<page>.json (the menu's hierarchy) by
// scripts/sync-help.mjs. src/help/manifest.json lists each page's route and
// its file; PageHelpButton shows only on those routes.

export interface PageHelp {
  url: string
  purpose: string[]
  features: { title: string; description: string; steps: string[]; validations: string[] }[]
  constraints: string[]
}

// Keyed by the page's menu-module address (src/lib/menuRoutes.ts), so help
// opens at both of a moved page's addresses (/student/event-management and
// /academic/event-management).
const HELP_FILES = new Map(Object.entries(helpFiles).map(([route, file]) => [canonicalPath(route), file]))

export function helpRouteFor(pathname: string | null): string | null {
  const route = canonicalPath(pathname ?? '')
  return HELP_FILES.has(route) ? route : null
}

function findPageName(nodes: MenuNode[] | undefined, route: string): string | null {
  for (const n of nodes ?? []) {
    if (n.url && n.url.replace(/\/+$/, '') === route) return n.name
    const found = findPageName(n.children, route)
    if (found) return found
  }
  return null
}

async function getPageHelp(route: string): Promise<PageHelp> {
  const res = await fetch(`/help/${HELP_FILES.get(route)}`)
  if (!res.ok) throw new Error(`Help for this page couldn't be loaded (${res.status}).`)
  return res.json()
}

// A side panel, not a modal: the page stays usable so the steps can be
// followed on screen while reading. Closes with ✕ or Esc; focus moves to
// the panel on open and back to the button that opened it on close.
// Rendered once, by the Header; opened from PageHelpButton.
export function HelpPanel({ route }: { route: string }) {
  const { data: menu } = useMenu()
  const pageName = findPageName(menu?.menu, route) ?? 'This page'

  const { data: help, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['page-help', route],
    queryFn: () => getPageHelp(route),
    staleTime: Infinity,
  })

  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => { headingRef.current?.focus() }, [])

  // Esc closes; on unmount focus goes back to the button that opened it.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      // A modal or drawer open over the page owns Esc.
      if (document.querySelector('.modal-overlay, .drawer-overlay')) return
      closePageHelp()
    }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); pageHelpOpener()?.focus() }
  }, [])

  // Features start closed and open one by one; Expand all / Collapse all
  // sets every one at once (null = left as the user opened them). The
  // header keys this panel by route, so it starts fresh on each page.
  const [openAll, setOpenAll] = useState<boolean | null>(null)

  return (
    <aside id="help-panel" className="help-panel" aria-labelledby="help-panel-title">
      <header className="help-panel-hdr">
        <span className="help-panel-icon" aria-hidden="true"><i className="lni lni-question-circle"></i></span>
        <div className="min-w-0 flex-1">
          <h2 id="help-panel-title" className="help-panel-title" ref={headingRef} tabIndex={-1}>{pageName}</h2>
          <p className="help-panel-sub">How this page works</p>
        </div>
        <button className="help-panel-close" onClick={closePageHelp} aria-label="Close help" title="Close (Esc)">
          <i className="lni lni-close" aria-hidden="true"></i>
        </button>
      </header>

      <div className="help-panel-body">
        {isLoading ? (
          <p className="help-panel-state" aria-live="polite">Loading help…</p>
        ) : isError || !help ? (
          <div className="help-panel-state" role="alert">
            <p>{(error as Error | null)?.message || "Help for this page couldn't be loaded."}</p>
            <button className="btn btn-neu btn-sm" onClick={() => refetch()} disabled={isFetching}>
              <i className="lni lni-reload" aria-hidden="true"></i> Retry
            </button>
          </div>
        ) : (
          <>
            {help.purpose.length > 0 && (
              <section className="help-card" aria-labelledby="help-purpose-h">
                <h3 id="help-purpose-h" className="help-card-title">
                  <span className="help-card-icon" aria-hidden="true"><i className="lni lni-target"></i></span>
                  Purpose
                </h3>
                {help.purpose.map((p, i) => <p key={i} className={i === 0 ? 'help-lede' : 'help-text'}>{p}</p>)}
              </section>
            )}

            {help.features.length > 0 && (
              <section className="help-card help-card-flush" aria-labelledby="help-features-h">
                <div className="help-card-row">
                  <h3 id="help-features-h" className="help-card-title">
                    <span className="help-card-icon" aria-hidden="true"><i className="lni lni-layers"></i></span>
                    Features
                    <span className="help-count">{help.features.length}</span>
                  </h3>
                  <button className="help-link-btn" onClick={() => setOpenAll(v => !v)} aria-pressed={!!openAll}>
                    {openAll ? 'Collapse all' : 'Expand all'}
                  </button>
                </div>
                <div className="help-features">
                  {help.features.map((f, i) => {
                    const hasDetail = f.steps.length > 0 || f.validations.length > 0
                    const head = (
                      <span className="help-feat-head">
                        <span className="help-feat-title">{f.title}</span>
                        {f.description && <span className="help-feat-desc">{f.description}</span>}
                      </span>
                    )
                    if (!hasDetail) return <div key={i} className="help-feat help-feat-plain">{head}</div>
                    return (
                      <details key={`${i}-${openAll}`} className="help-feat" open={openAll ?? undefined}>
                        <summary>
                          {head}
                          <span className="help-feat-chev" aria-hidden="true"><i className="lni lni-chevron-down"></i></span>
                        </summary>
                        <div className="help-feat-body">
                          {f.steps.length > 0 && (
                            <>
                              <div className="help-lbl">Steps</div>
                              <ol className="help-steps">{f.steps.map((s, j) => <li key={j}>{s}</li>)}</ol>
                            </>
                          )}
                          {f.validations.length > 0 && (
                            <>
                              <div className="help-lbl">Validations</div>
                              <ul className="help-checks">
                                {f.validations.map((v, j) => (
                                  <li key={j}><i className="lni lni-checkmark" aria-hidden="true"></i><span>{v}</span></li>
                                ))}
                              </ul>
                            </>
                          )}
                        </div>
                      </details>
                    )
                  })}
                </div>
              </section>
            )}

            {help.constraints.length > 0 && (
              <section className="help-card" aria-labelledby="help-constraints-h">
                <h3 id="help-constraints-h" className="help-card-title">
                  <span className="help-card-icon" aria-hidden="true"><i className="lni lni-lock"></i></span>
                  Constraints
                </h3>
                <ul className="help-bullets">{help.constraints.map((c, i) => <li key={i}>{c}</li>)}</ul>
              </section>
            )}
          </>
        )}
      </div>
    </aside>
  )
}

// "How this page works", a quiet link on the right of the page header
// (.pg-hdr), left of the page's own buttons if it has any. Renders nothing on
// a page without help.
export function PageHelpButton() {
  const route = helpRouteFor(usePathname())
  const open = usePageHelpOpen()
  if (!route) return null
  return (
    <button
      type="button"
      className={`pg-help-btn${open ? ' active' : ''}`}
      onClick={e => togglePageHelp(e.currentTarget)}
      aria-expanded={open}
      aria-controls={open ? 'help-panel' : undefined}
    >
      <i className="lni lni-question-circle" aria-hidden="true"></i> How this page works
    </button>
  )
}
