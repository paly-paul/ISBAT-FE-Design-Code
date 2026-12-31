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
  'noscript',
])

// The only tags kept inside an equation: what KaTeX writes for the editor's
// equation tool (components/MathTools.tsx). Anything else in there, HTML
// included, is dropped, since MathML can be used to smuggle markup past a
// sanitizer.
const MATH_TAGS = new Set([
  'math', 'semantics', 'annotation', 'mrow', 'mi', 'mn', 'mo', 'mtext', 'mspace', 'mstyle', 'mpadded', 'mphantom',
  'menclose', 'mfrac', 'msqrt', 'mroot', 'msub', 'msup', 'msubsup', 'munder', 'mover', 'munderover',
  'mtable', 'mtr', 'mtd',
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
    const walk = (node: Element, inMath = false) => {
      for (const child of Array.from(node.children)) {
        const tag = child.tagName.toLowerCase()
        const isMath = inMath || tag === 'math'
        if (DANGEROUS_TAGS.has(tag) || (isMath && !MATH_TAGS.has(tag))) {
          child.remove()
          continue
        }
        for (const attr of Array.from(child.attributes)) {
          const name = attr.name.toLowerCase()
          if (name.startsWith('on') || name === 'srcdoc') {
            child.removeAttribute(attr.name)
            continue
          }
          if (URL_ATTRS.has(name) && (isMath || isUnsafeUrl(attr.value))) {
            child.removeAttribute(attr.name)
          }
        }
        walk(child, isMath)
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
