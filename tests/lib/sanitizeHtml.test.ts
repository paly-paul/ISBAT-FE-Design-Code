import { describe, expect, it } from 'vitest'
import { equationHtml } from '@/components/MathTools'
import { sanitizeRichHtml } from '@/lib/sanitizeHtml'

// What the browser itself turns the HTML into, with nothing cleaned.
function asParsed(html: string) {
  return new DOMParser().parseFromString(html, 'text/html').body.innerHTML
}

describe('sanitizeRichHtml', () => {
  it.each([
    'x^2 + y_1^2', '\\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}', '\\sqrt[3]{x}', '\\int_0^\\infty e^{-x}\\,dx', '\\sum_{i=1}^{n} i',
    '\\lim_{x \\to 0} \\frac{\\sin x}{x}', '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}', '\\begin{cases} 1 & x>0 \\\\ 0 & x \\le 0 \\end{cases}',
    '\\overline{AB} \\cdot \\vec{v} \\cdot \\hat{x}', '\\underbrace{a+b}_{n}', '\\xrightarrow{k}', '\\text{if } a < b', '\\boxed{E=mc^2}',
    '\\cancel{x}', '\\color{red}{x}', '\\left( \\frac{a}{b} \\right]', '\\phantom{x}y', '\\begin{aligned} a &= b \\\\ c &= d \\end{aligned}', '\\mathbb{R} \\binom{n}{k}',
  ])('keeps the equation %s unchanged', latex => {
    for (const display of [false, true]) {
      const html = `<p>Solve ${equationHtml(latex, display)}&nbsp;now</p>`
      expect(sanitizeRichHtml(html)).toBe(asParsed(html))
    }
  })

  it('keeps the formatting the editor writes', () => {
    const html = '<p style="text-align: center;"><b>a</b><i>b</i><u>c</u><strike>d</strike><sub>1</sub><sup>2</sup><font face="Arial" size="5">e</font></p><ol><li>x</li></ol><blockquote>y</blockquote><img src="data:image/png;base64,AAAA"><a href="https://example.com">z</a>'
    expect(sanitizeRichHtml(html)).toBe(asParsed(html))
  })

  it.each([
    ['an event handler', '<img src=x onerror="alert(1)">'],
    ['a script', '<p>a</p><script>alert(1)</script>'],
    ['an svg', '<p>a</p><svg onload="alert(1)"></svg>'],
    ['a script link', '<a href="java\tscript:alert(1)">x</a>'],
    ['a noscript trick', '<p>a</p><noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>'],
    ['a link in an equation', '<math><mrow href="javascript:alert(1)"><mi>x</mi></mrow></math>'],
    ['a handler in an equation', '<math onclick="alert(1)"><mi onmouseover="alert(1)">x</mi></math>'],
    ['HTML in an equation', '<math><mtext><img src=x onerror="alert(1)"><style>x</style></mtext></math>'],
    ['HTML in annotation-xml', '<math><annotation-xml encoding="text/html"><img src=x onerror="alert(1)"></annotation-xml></math>'],
    ['a nested mglyph trick', '<math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=1 onerror=alert(1)&gt;">'],
  ])('removes %s', (_, html) => {
    // Parsed again, as the page does when it inserts the result.
    const again = new DOMParser().parseFromString(sanitizeRichHtml(html), 'text/html')
    const els = Array.from(again.body.querySelectorAll('*'))
    expect(els.some(e => Array.from(e.attributes).some(a => /^on/i.test(a.name) || /script:/i.test(a.value.replace(/\s/g, ''))))).toBe(false)
    expect(again.body.querySelector('script, svg, noscript, style, annotation-xml, mglyph, math img')).toBeNull()
  })
})
