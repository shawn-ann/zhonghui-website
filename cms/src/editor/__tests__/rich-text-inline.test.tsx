// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import RichTextControl from '../RichTextControl'

const body = (text: string) => ({
  root: {
    type: 'root', version: 1, direction: null, format: '', indent: 0,
    children: [{
      type: 'paragraph', version: 1, direction: null, format: '', indent: 0, textFormat: 0,
      children: [{ type: 'text', version: 1, detail: 0, format: 0, mode: 'normal', style: '', text, children: [] }],
    }],
  },
})

describe('RichTextControl inline mode', () => {
  it('renders the editor directly without the modal trigger', () => {
    render(<RichTextControl inline label="正文" value={null} onChange={() => {}} />)
    expect(document.querySelector('.rt-toolbar')).toBeTruthy()
    expect(document.querySelector('.rt-content')).toBeTruthy()
    expect(document.querySelector('.rt-color input[type=color]')).toBeTruthy()
    expect(document.querySelector('.rt-color-value')).toBeTruthy()
    expect(document.querySelector('.rt-open')).toBeNull()
    expect(document.querySelector('.rt-modal')).toBeNull()
  })

  it('exposes phase-1 formatting and block controls', () => {
    render(<RichTextControl inline label="正文" value={null} onChange={() => {}} />)
    for (const title of ['删除线', '行内代码', '下标', '上标', '文字高亮', '清除格式', '引用', '分割线', '两端对齐', '减少缩进', '增加缩进']) {
      expect(document.querySelector(`[title="${title}"]`)).toBeTruthy()
    }
    expect(document.querySelectorAll('.rt-style-group')).toHaveLength(3)
    expect(document.body.textContent).toContain('字号')
    expect(document.body.textContent).toContain('字距')
    expect(document.body.textContent).toContain('行距')
    expect(document.querySelector('.rt-link-card')).toBeNull()
    expect(document.body.textContent).toContain('H1')
    expect(document.body.textContent).toContain('H5')
    expect(document.body.textContent).toContain('链接')
  })

  it('accepts payload-format link nodes', () => {
    const value = {
      root: {
        type: 'root', version: 1, direction: null, format: '', indent: 0,
        children: [{
          type: 'paragraph', version: 1, direction: null, format: '', indent: 0, textFormat: 0,
          children: [{
            type: 'link', version: 3, direction: null, format: '', indent: 0,
            fields: { url: 'https://example.com', newTab: true },
            children: [{ type: 'text', version: 1, text: '链接', format: 0, detail: 0, mode: 'normal', style: '' }],
          }],
        }],
      },
    }
    try {
      render(<RichTextControl inline label="正文" value={value} onChange={() => {}} />)
    } catch (error) {
      console.log('RENDER ERROR', (error as any)?.errors ?? error)
      throw error
    }
    expect(document.querySelector('.rt-content a')?.getAttribute('href')).toBe('https://example.com')
  })

  it('keeps the modal trigger by default', () => {
    render(<RichTextControl label="正文" value={null} onChange={() => {}} />)
    expect(document.querySelector('.rt-open')).toBeTruthy()
    expect(document.querySelector('.rt-modal')).toBeNull()
  })

  it('re-syncs the editor when the incoming value is replaced', async () => {
    const { rerender } = render(<RichTextControl inline label="正文" value={body('旧内容')} onChange={() => {}} />)
    await waitFor(() => expect(document.querySelector('.rt-content')?.textContent).toContain('旧内容'))

    rerender(<RichTextControl inline label="正文" value={body('新内容')} onChange={() => {}} />)
    await waitFor(() => expect(document.querySelector('.rt-content')?.textContent).toContain('新内容'))
  })
})
