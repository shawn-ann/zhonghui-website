import { describe, it, expect } from 'vitest'
import { validateEditorDoc } from '../validate'
import type { EditorDoc } from '../types'

const doc = (blocks: any[]): EditorDoc => ({ id: 1, title: 'T', route: '/', blocks })

describe('validateEditorDoc', () => {
  it('accepts paddingCustom 0', () => {
    expect(validateEditorDoc(doc([
      { type: 'section', _id: 's1', paddingY: 'lg', paddingCustom: 0, children: [] },
    ]))).toBeNull()
  })

  it('reports a negative paddingCustom with block and value', () => {
    const error = validateEditorDoc(doc([
      { type: 'section', _id: 's1' },
      { type: 'section', _id: 's2' },
      { type: 'section', _id: 's3' },
      { type: 'section', _id: 's4' },
      { type: 'section', _id: 's5' },
      { type: 'section', _id: 's6', paddingY: 'lg', paddingCustom: -23, children: [] },
    ]))
    expect(error).toContain('区块 6')
    expect(error).toContain('分栏')
    expect(error).toContain('自定义上下内边距')
    expect(error).toContain('-23')
  })

  it('accepts zero for other numeric spacing fields', () => {
    expect(validateEditorDoc(doc([
      { type: 'section', _id: 's1', contentGap: 0, bgHeight: 0, children: [] },
      { type: 'grid', _id: 'g1', columns: 2, padding: 0, children: [] },
    ]))).toBeNull()
  })

  it('reports negative grid padding and section spacing', () => {
    expect(validateEditorDoc(doc([
      { type: 'grid', _id: 'g1', columns: 2, padding: -1, children: [] },
    ]))).toContain('网格')
    expect(validateEditorDoc(doc([
      { type: 'section', _id: 's1', contentGap: -2, children: [] },
    ]))).toContain('子项间距')
  })
})
