import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { blockNode } from '../../site/blocks'
import { lexicalToHtml, sanitizeHtml } from '../richText'
import type { RichTextBlock } from '../types'

describe('richtext renderer', () => {
  it('injects pre-converted html', () => {
    const b: RichTextBlock = { type: 'richtext', html: '<p>你好</p><ul><li>项</li></ul>' }
    const html = renderToStaticMarkup(blockNode(b))
    expect(html).toContain('<p>你好</p>')
    expect(html).toContain('<ul><li>项</li></ul>')
    expect(html).toContain('richtext')
  })
})

describe('lexicalToHtml', () => {
  it('returns empty string for empty input', () => {
    expect(lexicalToHtml(undefined)).toBe('')
  })

  it('renders phase-1 text formats and blocks', () => {
    const text = (value: string, format = 0, style = '') => ({
      type: 'text', text: value, format, style, detail: 0, mode: 'normal', version: 1,
    })
    const state = {
      root: {
        type: 'root', direction: null, format: '', indent: 0, version: 1,
        children: [
          { type: 'heading', tag: 'h1', direction: null, format: '', indent: 0, version: 1, children: [text('一级标题')] },
          { type: 'heading', tag: 'h5', direction: null, format: '', indent: 0, version: 1, children: [text('五级标题')] },
          { type: 'heading', tag: 'h4', direction: null, format: '', indent: 0, version: 1, children: [text('四级标题')] },
          { type: 'quote', direction: null, format: '', indent: 0, version: 1, children: [text('引用内容')] },
          { type: 'horizontalrule', version: 1 },
          {
            type: 'paragraph', direction: null, format: '', indent: 0, version: 1,
            children: [
              text('删除', 4), text('代码', 16), text('下标', 32), text('上标', 64),
              text('字距', 0, 'letter-spacing: 2px; background-color: #fff3b0'),
              text('字号行距', 0, 'font-size: 18px; line-height: 1.8'),
            ],
          },
        ],
      },
    }
    const html = lexicalToHtml(state)
    expect(html).toContain('<h1>一级标题</h1>')
    expect(html).toContain('<h5>五级标题</h5>')
    expect(html).toContain('<h4>四级标题</h4>')
    expect(html).toContain('<blockquote>引用内容</blockquote>')
    expect(html).toContain('<hr')
    expect(html).toContain('text-decoration: line-through')
    expect(html).toContain('<code>代码</code>')
    expect(html).toContain('<sub>下标</sub>')
    expect(html).toContain('<sup>上标</sup>')
    expect(html).toContain('letter-spacing: 2px')
    expect(html).toContain('background-color: #fff3b0')
    expect(html).toContain('font-size: 18px')
    expect(html).toContain('line-height: 1.8')
  })

  it('moves line-height from text to block elements', () => {
    const text = (value: string) => ({
      type: 'text', text: value, format: 0, style: 'line-height: 1.4;', detail: 0, mode: 'normal', version: 1,
    })
    const state = {
      root: {
        type: 'root', direction: null, format: '', indent: 0, version: 1,
        children: [
          { type: 'paragraph', direction: null, format: 'justify', indent: 0, version: 1, textFormat: 0, children: [text('段落')] },
          {
            type: 'list', tag: 'ol', listType: 'number', start: 1, direction: null, format: '', indent: 0, version: 1,
            children: [{
              type: 'listitem', value: 1, format: '', indent: 0, version: 1, direction: null,
              children: [text('列表')],
            }],
          },
        ],
      },
    }
    const html = lexicalToHtml(state)
    expect(html).toMatch(/<p[^>]*line-height:1\.4/)
    expect(html).toMatch(/<p[^>]*text-align:\s*justify/)
    expect(html).toMatch(/<li[^>]*line-height:1\.4/)
  })

  it('renders editor-format links with url and target', () => {
    const state = {
      root: {
        type: 'root', direction: null, format: '', indent: 0, version: 1,
        children: [{
          type: 'link', url: 'https://example.com', target: '_blank', rel: 'noopener noreferrer', version: 3,
          children: [{ type: 'text', text: '链接', version: 1 }],
        }],
      },
    }
    const html = lexicalToHtml(state)
    expect(html).toContain('href="https://example.com"')
    expect(html).toContain('target="_blank"')
  })

  it('drops dangerous URL from a link node', () => {
    const state = {
      root: {
        type: 'root',
        children: [
          {
            type: 'link',
            fields: { url: 'javascript:alert(1)', newTab: false },
            children: [{ type: 'text', text: 'click', version: 1 }],
            version: 3,
          },
        ],
        direction: 'ltr',
        format: '',
        indent: 0,
        version: 1,
      },
    }
    const html = lexicalToHtml(state)
    expect(html).not.toContain('javascript:')
  })
})

describe('sanitizeHtml', () => {
  it('neutralizes javascript: and data: urls', () => {
    expect(sanitizeHtml('<a href="javascript:alert(1)">x</a>')).not.toContain('javascript:')
    expect(sanitizeHtml('<img src="data:text/html,x">')).not.toContain('data:')
    expect(sanitizeHtml('<a href="https://ok.com">x</a>')).toContain('https://ok.com')
  })
  it('lexicalToHtml returns empty for null and non-object', () => {
    expect(lexicalToHtml(null)).toBe('')
    expect(lexicalToHtml('str')).toBe('')
  })
})
