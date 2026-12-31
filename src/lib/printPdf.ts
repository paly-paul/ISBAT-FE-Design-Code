import { saveBlob } from './xlsx'

/**
 * Opens an authenticated PDF Blob and triggers the browser print dialog
 * (designed for plain A4 paper). Falls back to opening a new tab or saving
 * the file if an inline print frame is blocked.
 */
export function printPdfBlob(blob: Blob, fallbackFilename = 'document.pdf'): void {
  const pdfBlob = blob.type === 'application/pdf'
    ? blob
    : new Blob([blob], { type: 'application/pdf' })

  if (typeof window === 'undefined' || typeof document === 'undefined' || !window.URL?.createObjectURL) {
    saveBlob(pdfBlob, fallbackFilename)
    return
  }

  const url = window.URL.createObjectURL(pdfBlob)
  const iframe = document.createElement('iframe')
  iframe.style.position = 'fixed'
  iframe.style.right = '0'
  iframe.style.bottom = '0'
  iframe.style.width = '1px'
  iframe.style.height = '1px'
  iframe.style.opacity = '0'
  iframe.style.pointerEvents = 'none'
  iframe.style.border = '0'
  iframe.setAttribute('aria-hidden', 'true')
  iframe.src = url

  let cleaned = false
  const scheduleCleanup = () => {
    if (cleaned) return
    cleaned = true
    window.setTimeout(() => {
      iframe.remove()
      window.URL.revokeObjectURL(url)
    }, 60_000)
  }

  iframe.onload = () => {
    try {
      const win = iframe.contentWindow
      if (win && typeof win.print === 'function') {
        win.focus()
        win.print()
        scheduleCleanup()
        return
      }
    } catch {
      // Cross-frame print blocked by browser; fall back below.
    }
    const tab = window.open(url, '_blank')
    if (!tab) saveBlob(pdfBlob, fallbackFilename)
    scheduleCleanup()
  }

  document.body.appendChild(iframe)
}
