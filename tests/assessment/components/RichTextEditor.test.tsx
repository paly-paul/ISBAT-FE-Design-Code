import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { equationHtml } from '@/components/MathTools'
import { RichTextEditor } from '@/components/RichTextEditor'

function updateSelection(editor: HTMLElement, start: Text, end: Text = start, collapsed = false) {
  const range = document.createRange()
  range.setStart(start, collapsed ? Math.min(1, start.length) : 0)
  if (collapsed) {
    range.collapse(true)
  } else {
    range.setEnd(end, end.textContent?.length ?? 0)
  }

  act(() => {
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))
  })

  expect(editor.contains(window.getSelection()?.focusNode ?? null)).toBe(true)
}

describe('RichTextEditor format dropdowns', () => {
  it('shows the formatting at the focus end of a selection across differently formatted text', () => {
    const { container } = render(
      <RichTextEditor
        value={'<p><span style="font-family: Arial; font-size: 12px">first</span><span style="font-family: Georgia; font-size: 24px">second</span></p>'}
        onChange={() => {}}
      />,
    )
    const editor = container.querySelector('[contenteditable="true"]') as HTMLElement
    const [first, second] = editor.querySelectorAll('span')

    updateSelection(editor, first.firstChild as Text, second.firstChild as Text)

    expect(screen.getByTitle('Font Family')).toHaveValue('Georgia')
    expect(screen.getByTitle('Font Size')).toHaveValue('5')
  })

  it('shows inherited formatting at a collapsed cursor position', () => {
    const { container } = render(
      <RichTextEditor
        value={'<p><span style="font-family: Times New Roman; font-size: 13px">cursor</span></p>'}
        onChange={() => {}}
      />,
    )
    const editor = container.querySelector('[contenteditable="true"]') as HTMLElement
    const text = editor.querySelector('span')?.firstChild as Text

    updateSelection(editor, text, text, true)

    expect(screen.getByTitle('Font Family')).toHaveValue('Times New Roman')
    expect(screen.getByTitle('Font Size')).toHaveValue('2')
  })
})

describe('RichTextEditor loading saved HTML', () => {
  it('drops harmful code before it reaches the page', () => {
    const { container } = render(<RichTextEditor value={'<p>Question</p><img src="x" onerror="alert(1)"><script>alert(1)</script>'} onChange={() => {}} />)
    const editor = container.querySelector('[contenteditable="true"]') as HTMLElement

    expect(editor).toHaveTextContent('Question')
    expect(editor.querySelector('[onerror], script')).toBeNull()
  })

  it('keeps an equation through open, edit and save', () => {
    const onChange = vi.fn()
    const { container } = render(<RichTextEditor value={`<p>Solve ${equationHtml('\\frac{a}{b}', false)}&nbsp;</p>`} onChange={onChange} />)
    const editor = container.querySelector('[contenteditable="true"]') as HTMLElement
    const equation = editor.querySelector('.rte-math')!.outerHTML
    expect(equation).toContain('<mfrac>')
    expect(onChange).not.toHaveBeenCalled()

    editor.querySelector('p')!.append('for a.')
    fireEvent.input(editor)

    const saved = onChange.mock.lastCall![0] as string
    expect(saved).toContain('for a.')
    expect(saved).toContain(equation)
    expect(equation).toContain('data-latex="\\frac{a}{b}"')
  })
})
