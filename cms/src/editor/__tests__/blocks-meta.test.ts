import { describe, it, expect } from 'vitest'
import { BLOCKS, isLayout, allowedChildTypes, blockSummary, makeDefaultBlock } from '../blocks'
import { gridContent } from '../../blocks/gridContent'

describe('component categories', () => {
  it('classifies layout vs content', () => {
    expect(isLayout('section')).toBe(true)
    expect(isLayout('grid')).toBe(true)
    expect(isLayout('gridRow')).toBe(true)
    expect(isLayout('gridCell')).toBe(true)
    expect(isLayout('hscroll')).toBe(true)
    expect(isLayout('image')).toBe(false)
  })
  it('allowed children: section = layout blocks; grid = cards/text', () => {
    expect(allowedChildTypes('section')).toEqual(['heading', 'grid', 'gallery', 'banner', 'slider', 'richtext', 'infoList', 'entries', 'zigzag', 'steps', 'iconList', 'hscroll', 'stack'])
    expect(allowedChildTypes('grid')).toEqual(['heading', 'richtext', 'image', 'imageText', 'iconCard', 'stack', 'steps'])
    expect(allowedChildTypes('grid', 'rows')).toEqual(['gridRow'])
    expect(allowedChildTypes('gridRow')).toEqual(['gridCell'])
    expect(allowedChildTypes('gridCell')).toEqual(['heading', 'richtext', 'image', 'imageText', 'iconCard', 'stack', 'steps'])
    expect(allowedChildTypes('hscroll')).toEqual(['imageText'])
    expect(allowedChildTypes('stack')).toEqual(['heading', 'image', 'imageText', 'iconCard', 'gallery', 'richtext'])
    expect(allowedChildTypes('image')).toEqual([])
  })
  it('allows richtext in grid and grid cell configs', () => {
    expect(gridContent.map((block) => block.slug)).toContain('richtext')
  })

  it('summary for text/heading', () => {
    expect(blockSummary({ type: 'heading', title: '项目一览' } as any)).toBe('项目一览')
    expect(blockSummary({ type: 'grid', columns: 3 } as any)).toContain('3')
    expect(blockSummary({ type: 'gridRow', columns: 6, children: [] } as any)).toContain('6')
    expect(blockSummary({ type: 'gridCell', children: [] } as any)).toBe('空格子')
  })
  it('applies default content and media when adding blocks', () => {
    const media = { image: '/img.jpg', images: ['/a.jpg', '/b.jpg'], icon: '/i.svg' }
    expect(makeDefaultBlock('image', media)).toMatchObject({ media: '/img.jpg' })
    expect(makeDefaultBlock('imageText', media)).toMatchObject({
      media: '/img.jpg', title: '图文卡片', titleColor: '#8A0E4B', descColor: '#000000',
    })
    expect(makeDefaultBlock('iconCard', media)).toMatchObject({
      icon: '/i.svg', title: '图标卡片', titleColor: '#8A0E4B', descColor: '#000000',
    })
    expect(makeDefaultBlock('gallery', media)).toMatchObject({ images: ['/a.jpg'] })
    expect(makeDefaultBlock('slider', media)).toMatchObject({ images: ['/a.jpg'] })
    expect(makeDefaultBlock('banner')).toMatchObject({
      title: '横幅标题', titleColor: '#8A0E4B', subColor: '#000000',
    })
    expect(makeDefaultBlock('heading')).toMatchObject({
      titleColor: '#8A0E4B', subtitleColor: '#000000',
    })
    expect(makeDefaultBlock('richtext')).toMatchObject({ html: expect.stringContaining('富文本内容') })
  })

  it('content blocks no longer expose background settings', () => {
    for (const t of ['image', 'imageText', 'richtext', 'gallery', 'slider'] as const) {
      const keys = BLOCKS[t].fields.map((f) => f.key)
      expect(keys).not.toContain('bg')
      expect(keys).not.toContain('alt')
    }
  })
})
