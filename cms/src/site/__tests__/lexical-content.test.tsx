import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import LexicalContent from '../LexicalContent'

const data = (children: unknown[]) => ({ root: { type: 'root', children } })

describe('LexicalContent', () => {
  it('renders empty paragraphs with a line break', () => {
    const html = renderToStaticMarkup(
      <LexicalContent data={data([
        { type: 'paragraph', children: [] },
        { type: 'paragraph', children: [{ type: 'text', text: '正文', format: 0, style: '' }] },
      ])} />,
    )
    expect(html).toContain('<p><br/></p>')
    expect(html).toContain('<p>正文</p>')
  })

  it('moves line-height from text styles to the paragraph block', () => {
    const html = renderToStaticMarkup(
      <LexicalContent data={data([
        { type: 'paragraph', children: [{ type: 'text', text: '行距', format: 0, style: 'line-height: 1.4;' }] },
      ])} />,
    )
    expect(html).toMatch(/<p style="line-height:1\.4">/)
  })
})
