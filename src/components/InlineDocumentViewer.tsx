'use client'
import { useEffect, useState } from 'react'
import { DocumentPreview, resolveDocumentPreview } from '@/lib/documentViewer'

// In-page counterpart of DocumentPreviewModal: the same document shown inline
// in a fixed-height box instead of a popup. PDFs and Office files go in an
// iframe, images as <img>, plain text in a <pre>. A presigned S3 URL can't go
// straight into an iframe (it is signed to force a download), so the file is
// resolved first — see resolveDocumentPreview in lib/documentViewer.ts.
export function InlineDocumentViewer({ url, title, height = 480 }: { url: string; title: string; height?: number }) {
  const [preview, setPreview] = useState<DocumentPreview | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    let current: DocumentPreview | null = null
    setPreview(null)
    setFailed(false)
    resolveDocumentPreview(url)
      .then(p => { if (cancelled) p.revoke(); else { current = p; setPreview(p) } })
      .catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true; current?.revoke() }
  }, [url])

  return (
    <div
      className="rounded-xl border border-slate-300 overflow-hidden"
      style={{ height, background: 'var(--g100)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
    >
      {failed ? (
        <div className="empty">
          <div className="empty-icon"><i className="lni lni-warning"></i></div>
          <div className="empty-title">Couldn&apos;t Load File</div>
          <div className="empty-sub">The link may have expired. Try downloading it instead.</div>
        </div>
      ) : !preview ? (
        <span style={{ color: 'var(--g400)', fontSize: 12.5 }}>Loading file…</span>
      ) : preview.kind === 'image' ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={preview.src} alt={title} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
      ) : preview.kind === 'text' ? (
        <pre className="font-mono" style={{ alignSelf: 'stretch', width: '100%', margin: 0, padding: '14px 18px', overflow: 'auto', background: 'var(--white)', color: 'var(--g800)', fontSize: 12.5, lineHeight: 1.6, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
          {preview.text || 'This file is empty.'}
        </pre>
      ) : preview.kind === 'pdf' || preview.kind === 'office' ? (
        <iframe src={preview.src} title={title} style={{ width: '100%', height: '100%', border: 'none', background: 'var(--white)' }} />
      ) : (
        <div className="empty">
          <div className="empty-icon"><i className="lni lni-files"></i></div>
          <div className="empty-title">Preview Not Available</div>
          <div className="empty-sub">This file type can&apos;t be shown in the browser. Download it to view.</div>
        </div>
      )}
    </div>
  )
}
