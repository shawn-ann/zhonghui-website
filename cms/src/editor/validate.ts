import type { Block, EditorDoc } from './types'

const BLOCK_LABELS: Partial<Record<Block['type'], string>> = {
  section: '分栏',
  grid: '网格',
  gridRow: '行',
  gridCell: '格子',
  imageText: '图文卡片',
  iconCard: '图标卡片',
  stack: '纵向容器',
  richtext: '富文本',
}

const SECTION_FIELDS: Array<[string, string]> = [
  ['paddingCustom', '自定义上下内边距'],
  ['contentGap', '子项间距'],
  ['bgHeight', '背景高度'],
]

function validateBlock(block: Block, index: number, prefix: string): string | null {
  const label = BLOCK_LABELS[block.type] || block.type
  const where = `${prefix}区块 ${index + 1}（${label}）`

  if (block.type === 'section') {
    for (const [key, fieldLabel] of SECTION_FIELDS) {
      const value = (block as unknown as Record<string, unknown>)[key]
      if (typeof value === 'number' && value < 0) {
        return `${where}的「${fieldLabel}」不能小于 0，当前值为 ${value}。`
      }
    }
  }

  if (block.type === 'grid' && typeof block.padding === 'number' && block.padding < 0) {
    return `${where}的「内容内边距」不能小于 0，当前值为 ${block.padding}。`
  }

  const children = 'children' in block && Array.isArray(block.children) ? block.children : []
  for (let i = 0; i < children.length; i += 1) {
    const error = validateBlock(children[i], i, `${where} > `)
    if (error) return error
  }
  return null
}

/** 返回第一条可读的校验错误；null 表示所有数值都在允许范围内。 */
export function validateEditorDoc(doc: EditorDoc): string | null {
  for (let i = 0; i < (doc.blocks || []).length; i += 1) {
    const error = validateBlock(doc.blocks[i], i, '')
    if (error) return error
  }
  return null
}
