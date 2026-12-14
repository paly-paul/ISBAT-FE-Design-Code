const DANGEROUS_TAGS = new Set([
  'script',
  'iframe',
  'object',
  'embed',
  'applet',
  'style',
  'link',
  'meta',
  'base',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'svg',
  'math',
])

const URL_ATTRS = new Set(['href', 'src', 'xlink:href', 'action', 'formaction', 'poster'])

function isUnsafeUrl(value: string): boolean {
  const normalized = value.replace(/[\u0000-\u0020]+/g, '').toLowerCase()
  return (
    normalized.startsWith('javascript:') ||
    normalized.startsWith('vbscript:') ||
    normalized.startsWith('data:text/html')
  )
}

/**
 * Sanitizes rich-text HTML before rendering with dangerouslySetInnerHTML.
 * Strips executable elements, event-handler attributes, and scriptable URLs
 * while preserving safe formatting and equation markup.
 */
export function sanitizeRichHtml(html: string): string {
  if (!html) return ''

  if (typeof window !== 'undefined' && typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const walk = (node: Element) => {
      for (const child of Array.from(node.children)) {
        const tag = child.tagName.toLowerCase()
        if (DANGEROUS_TAGS.has(tag)) {
          child.remove()
          continue
        }
        for (const attr of Array.from(child.attributes)) {
          const name = attr.name.toLowerCase()
          if (name.startsWith('on') || name === 'srcdoc') {
            child.removeAttribute(attr.name)
            continue
          }
          if (URL_ATTRS.has(name) && isUnsafeUrl(attr.value)) {
            child.removeAttribute(attr.name)
          }
        }
        walk(child)
      }
    }
    walk(doc.body)
    return doc.body.innerHTML
  }

  return html
    .replace(/<(script|iframe|object|embed|style|svg)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|iframe|object|embed|link|meta|base)\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(['"])\s*(?:javascript|vbscript|data:text\/html):[\s\S]*?\2/gi, '$1=$2#$2')
}
