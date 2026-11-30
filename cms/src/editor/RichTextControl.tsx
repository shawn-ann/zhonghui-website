'use client'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin'
import { ListPlugin } from '@lexical/react/LexicalListPlugin'
import { LinkPlugin } from '@lexical/react/LexicalLinkPlugin'
import { OnChangePlugin } from '@lexical/react/LexicalOnChangePlugin'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { HeadingNode, QuoteNode, $createHeadingNode, $createQuoteNode, $isHeadingNode, $isQuoteNode } from '@lexical/rich-text'
import { ListNode, ListItemNode, INSERT_ORDERED_LIST_COMMAND, INSERT_UNORDERED_LIST_COMMAND, $isListItemNode } from '@lexical/list'
import { LinkNode, AutoLinkNode, TOGGLE_LINK_COMMAND, $isLinkNode } from '@lexical/link'
import { $getSelectionStyleValueForProperty, $patchStyleText, $setBlocksType } from '@lexical/selection'
import {
  $createParagraphNode, $getNodeByKey, $getRoot, $getSelection, $isElementNode, $isParagraphNode,
  $isRangeSelection, $isTextNode, $setSelection,
  FORMAT_ELEMENT_COMMAND, FORMAT_TEXT_COMMAND, INDENT_CONTENT_COMMAND, OUTDENT_CONTENT_COMMAND,
  UNDO_COMMAND, REDO_COMMAND, type LexicalEditor, type LexicalNode, type RangeSelection,
} from 'lexical'
import { $createHorizontalRuleNode, HorizontalRuleNode } from '@lexical/extension'
import { $insertNodeToNearestRoot } from '@lexical/utils'
import { ImageRowNode, $insertImageRow } from './ImageRowNode'
import { ImageNode, $insertImage } from './ImageNode'
import MediaModal from './MediaModal'
import { normalizeHexColor } from './colorValue'

const SPACING_PRESETS = ['0.5px', '1px', '2px']
const FONT_SIZE_PRESETS = ['14px', '16px', '18px', '24px', '32px']
const LINE_HEIGHT_PRESETS = ['1.4', '1.6', '1.8', '2']

function StyleGroup({
  label, presets, value, custom, input, onPick, onCustom, onInput, onInputFocus, onCommit,
}: {
  label: string
  presets: string[]
  value: string
  custom: boolean
  input: string
  onPick: (value: string | null) => void
  onCustom: () => void
  onInput: (value: string) => void
  onInputFocus?: () => void
  onCommit: () => void
}) {
  return (
    <span className="rt-style-group">
      <span className="rt-style-label">{label}</span>
      <button type="button" className={!value ? 'is-active' : undefined} onClick={() => onPick(null)}>默认</button>
      {presets.map((preset) => (
        <button
          key={preset}
          type="button"
          className={value === preset ? 'is-active' : undefined}
          onClick={() => onPick(preset)}
        >{preset.replace('px', '')}</button>
      ))}
      <button type="button" className={custom ? 'is-active' : undefined} onClick={onCustom}>自定义</button>
      {custom ? (
        <input
          className="rt-style-input"
          type="number"
          min={0}
          step={0.5}
          value={input}
          aria-label={`${label}自定义`}
          onFocus={onInputFocus}
          onChange={(e) => onInput(e.target.value)}
          onBlur={onCommit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              onCommit()
              e.currentTarget.blur()
            }
          }}
        />
      ) : null}
    </span>
  )
}

function Toolbar() {
  const [editor] = useLexicalComposerContext()
  const [picker, setPicker] = useState<'image' | 'gallery' | null>(null)
  const [color, setColor] = useState('')
  const [colorText, setColorText] = useState('')
  const [highlight, setHighlight] = useState('')
  const [spacing, setSpacing] = useState('')
  const [spacingInput, setSpacingInput] = useState('')
  const [customSpacing, setCustomSpacing] = useState(false)
  const [fontSize, setFontSize] = useState('')
  const [fontSizeInput, setFontSizeInput] = useState('')
  const [customFontSize, setCustomFontSize] = useState(false)
  const [lineHeight, setLineHeight] = useState('')
  const [lineHeightInput, setLineHeightInput] = useState('')
  const [customLineHeight, setCustomLineHeight] = useState(false)
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkUrl, setLinkUrl] = useState('')
  const [linkNewTab, setLinkNewTab] = useState(false)
  const savedSelection = useRef<RangeSelection | null>(null)
  const editingStyle = useRef(false)

  useEffect(() => {
    return editor.registerUpdateListener(({ editorState }) => {
      editorState.read(() => {
        const selection = $getSelection()
        if ($isRangeSelection(selection) && !selection.isCollapsed()) {
          savedSelection.current = selection.clone()
        }
      })
    })
  }, [editor])

  const rememberSelection = () => {
    editor.getEditorState().read(() => {
      const selection = $getSelection()
      if (!$isRangeSelection(selection)) return
      if (!selection.isCollapsed() || !savedSelection.current) {
        savedSelection.current = selection.clone()
      }
    })
  }

  useEffect(() => {
    const syncStyles = () => {
      editor.getEditorState().read(() => {
        const selection = $getSelection()
        if (!$isRangeSelection(selection)) return
        const value = normalizeHexColor($getSelectionStyleValueForProperty(selection, 'color', ''))
        const bg = normalizeHexColor($getSelectionStyleValueForProperty(selection, 'background-color', ''))
        const rawSpacing = $getSelectionStyleValueForProperty(selection, 'letter-spacing', '')
        const normalizedSpacing = rawSpacing === 'normal' ? '' : rawSpacing
        const rawFontSize = $getSelectionStyleValueForProperty(selection, 'font-size', '')
        const rawLineHeight = $getSelectionStyleValueForProperty(selection, 'line-height', '')
        const normalizedLineHeight = rawLineHeight === 'normal' ? '' : rawLineHeight
        setColor(value)
        setColorText(value)
        setHighlight(bg)
        if (editingStyle.current) return
        setSpacing(normalizedSpacing)
        if (normalizedSpacing && !SPACING_PRESETS.includes(normalizedSpacing)) {
          setCustomSpacing(true)
          setSpacingInput(normalizedSpacing.replace(/px$/, ''))
        } else {
          setCustomSpacing(false)
        }
        setFontSize(rawFontSize)
        if (rawFontSize && !FONT_SIZE_PRESETS.includes(rawFontSize)) {
          setCustomFontSize(true)
          setFontSizeInput(rawFontSize.replace(/px$/, ''))
        } else {
          setCustomFontSize(false)
        }
        setLineHeight(normalizedLineHeight)
        if (normalizedLineHeight && !LINE_HEIGHT_PRESETS.includes(normalizedLineHeight)) {
          setCustomLineHeight(true)
          setLineHeightInput(normalizedLineHeight.replace(/px$/, ''))
        } else {
          setCustomLineHeight(false)
        }
      })
    }
    syncStyles()
    return editor.registerUpdateListener(syncStyles)
  }, [editor])

  const format = (value: 'bold' | 'italic' | 'underline' | 'strikethrough' | 'code' | 'subscript' | 'superscript') => {
    editor.dispatchCommand(FORMAT_TEXT_COMMAND, value)
  }

  const block = (type: 'paragraph' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5') => {
    editor.update(() => {
      const selection = $getSelection()
      if (!$isRangeSelection(selection)) return
      $setBlocksType(selection, () => (type === 'paragraph' ? $createParagraphNode() : $createHeadingNode(type)))
    })
  }

  const toggleQuote = () => {
    editor.update(() => {
      const selection = $getSelection()
      if (!$isRangeSelection(selection)) return
      const inQuote = selection.getNodes().some((node) => $isQuoteNode(node) || $isQuoteNode(node.getParent()))
      $setBlocksType(selection, () => (inQuote ? $createParagraphNode() : $createQuoteNode()))
    })
  }

  const horizontalRule = () => {
    editor.update(() => {
      $insertNodeToNearestRoot($createHorizontalRuleNode())
    })
  }

  const list = (type: 'ul' | 'ol') => {
    editor.dispatchCommand(type === 'ul' ? INSERT_UNORDERED_LIST_COMMAND : INSERT_ORDERED_LIST_COMMAND, undefined)
  }

  const indent = (direction: 'in' | 'out') => {
    editor.dispatchCommand(direction === 'in' ? INDENT_CONTENT_COMMAND : OUTDENT_CONTENT_COMMAND, undefined)
  }

  const align = (value: 'left' | 'center' | 'right' | 'justify') => {
    editor.dispatchCommand(FORMAT_ELEMENT_COMMAND, value)
  }

  const focusParagraph = (key: string | null) => {
    window.setTimeout(() => {
      editor.focus()
      if (!key) return
      editor.update(() => {
        const node = $getNodeByKey(key)
        if ($isElementNode(node)) node.selectStart()
      })
    }, 50)
  }

  const applyStyle = (patch: Record<string, string | null>) => {
    const saved = savedSelection.current
    editor.update(() => {
      const current = $getSelection()
      const base = $isRangeSelection(current) ? current : null
      const selection = base && !base.isCollapsed()
        ? base
        : saved && !saved.isCollapsed()
          ? saved
          : base
      if (!selection) return
      if (selection !== current) $setSelection(selection)
      $patchStyleText(selection, patch)
      savedSelection.current = selection.clone()
    })
  }

  const applyColor = (color: string | null) => {
    applyStyle({ color })
  }

  const applyHighlight = (color: string | null) => {
    applyStyle({ 'background-color': color })
  }

  const applySpacing = (value: string | null) => {
    applyStyle({ 'letter-spacing': value })
    setSpacing(value || '')
  }

  const commitSpacingInput = () => {
    editingStyle.current = false
    const next = Number(spacingInput)
    if (!Number.isFinite(next) || next < 0) {
      setSpacingInput(spacing.replace(/px$/, ''))
      return
    }
    applySpacing(next === 0 ? null : `${next}px`)
    setCustomSpacing(false)
  }

  const applyFontSize = (value: string | null) => {
    applyStyle({ 'font-size': value })
    setFontSize(value || '')
  }

  const commitFontSizeInput = () => {
    editingStyle.current = false
    const next = Number(fontSizeInput)
    if (!Number.isFinite(next) || next <= 0) {
      setFontSizeInput(fontSize.replace(/px$/, ''))
      return
    }
    applyFontSize(`${next}px`)
    setCustomFontSize(false)
  }

  const applyLineHeight = (value: string | null) => {
    applyStyle({ 'line-height': value })
    setLineHeight(value || '')
  }

  const commitLineHeightInput = () => {
    editingStyle.current = false
    const next = Number(lineHeightInput)
    if (!Number.isFinite(next) || next <= 0) {
      setLineHeightInput(lineHeight.replace(/px$/, ''))
      return
    }
    applyLineHeight(String(next))
    setCustomLineHeight(false)
  }

  const clearFormatting = () => {
    const saved = savedSelection.current
    editor.update(() => {
      const current = $getSelection()
      const base = $isRangeSelection(current) ? current : null
      const selection = base && !base.isCollapsed()
        ? base
        : saved && !saved.isCollapsed()
          ? saved
          : base
      if (!selection) return
      if (selection !== current) $setSelection(selection)
      selection.setFormat(0)
      $patchStyleText(selection, {
        color: null, 'background-color': null, 'letter-spacing': null, 'font-size': null, 'line-height': null,
      })
      savedSelection.current = selection.clone()
    })
  }

  const commitColorText = () => {
    const next = normalizeHexColor(colorText)
    if (next) {
      setColor(next)
      setColorText(next)
      applyColor(next)
    } else {
      setColorText(color)
    }
  }

  const openLink = () => {
    editor.getEditorState().read(() => {
      const selection = $getSelection()
      if (!$isRangeSelection(selection)) return
      const link = selection.getNodes()
        .map((node) => ($isLinkNode(node) ? node : $isLinkNode(node.getParent()) ? node.getParent() : null))
        .find(Boolean) as LinkNode | null
      setLinkUrl(link?.getURL() || '')
      setLinkNewTab(link?.getTarget() === '_blank')
    })
    setLinkOpen(true)
  }

  const applyLink = () => {
    const url = linkUrl.trim()
    editor.dispatchCommand(TOGGLE_LINK_COMMAND, url
      ? { url, target: linkNewTab ? '_blank' : null, rel: linkNewTab ? 'noopener noreferrer' : null }
      : null)
    setLinkOpen(false)
  }

  const removeLink = () => {
    editor.dispatchCommand(TOGGLE_LINK_COMMAND, null)
    setLinkOpen(false)
  }

  return (
    <>
    <div
      className="rt-toolbar"
      onMouseDown={(e) => {
        rememberSelection()
        if ((e.target as HTMLElement).closest('button')) e.preventDefault()
      }}
    >
      <button type="button" onClick={() => format('bold')} title="加粗"><b>B</b></button>
      <button type="button" onClick={() => format('italic')} title="斜体"><i>I</i></button>
      <button type="button" onClick={() => format('underline')} title="下划线"><u>U</u></button>
      <button type="button" onClick={() => format('strikethrough')} title="删除线"><s>S</s></button>
      <button type="button" onClick={() => format('code')} title="行内代码"><code>{'<>'}</code></button>
      <button type="button" onClick={() => format('subscript')} title="下标">x₂</button>
      <button type="button" onClick={() => format('superscript')} title="上标">x²</button>
      <label className="rt-color" title="文字颜色">
        <input
          type="color"
          value={color || '#5A4A52'}
          onMouseDown={rememberSelection}
          onChange={(e) => {
            const next = normalizeHexColor(e.target.value)
            setColor(next)
            setColorText(next)
            applyColor(next)
          }}
        />
        <input
          className="rt-color-value"
          value={colorText}
          placeholder="默认色"
          aria-label="文字颜色色号"
          spellCheck={false}
          onFocus={rememberSelection}
          onChange={(e) => setColorText(e.target.value)}
          onBlur={commitColorText}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              commitColorText()
              e.currentTarget.blur()
            }
          }}
        />
      </label>
      <button type="button" onClick={() => { setColor(''); setColorText(''); applyColor(null) }} title="清除文字颜色">默认色</button>
      <label className="rt-highlight" title="文字高亮">
        <span>高亮</span>
        <input
          type="color"
          value={highlight || '#fff3b0'}
          onMouseDown={rememberSelection}
          onChange={(e) => {
            const next = normalizeHexColor(e.target.value)
            setHighlight(next)
            applyHighlight(next)
          }}
        />
      </label>
      {highlight ? (
        <button type="button" onClick={() => { setHighlight(''); applyHighlight(null) }} title="清除高亮">清除高亮</button>
      ) : null}
      <span className="rt-divider" />
      <StyleGroup
        label="字号"
        presets={FONT_SIZE_PRESETS}
        value={fontSize}
        custom={customFontSize}
        input={fontSizeInput}
        onPick={(value) => { editingStyle.current = false; setCustomFontSize(false); applyFontSize(value) }}
        onCustom={() => {
          rememberSelection()
          setCustomFontSize(true)
          setFontSizeInput(fontSize.replace(/px$/, '') || '16')
        }}
        onInput={(value) => {
          setFontSizeInput(value)
          const next = Number(value)
          if (Number.isFinite(next) && next > 0) applyFontSize(`${next}px`)
        }}
        onInputFocus={() => { editingStyle.current = true }}
        onCommit={commitFontSizeInput}
      />
      <StyleGroup
        label="字距"
        presets={SPACING_PRESETS}
        value={spacing}
        custom={customSpacing}
        input={spacingInput}
        onPick={(value) => { editingStyle.current = false; setCustomSpacing(false); applySpacing(value) }}
        onCustom={() => {
          rememberSelection()
          setCustomSpacing(true)
          setSpacingInput(spacing.replace(/px$/, '') || '0')
        }}
        onInput={(value) => {
          setSpacingInput(value)
          const next = Number(value)
          if (Number.isFinite(next) && next >= 0) applySpacing(next === 0 ? null : `${next}px`)
        }}
        onInputFocus={() => { editingStyle.current = true }}
        onCommit={commitSpacingInput}
      />
      <StyleGroup
        label="行距"
        presets={LINE_HEIGHT_PRESETS}
        value={lineHeight}
        custom={customLineHeight}
        input={lineHeightInput}
        onPick={(value) => { editingStyle.current = false; setCustomLineHeight(false); applyLineHeight(value) }}
        onCustom={() => {
          rememberSelection()
          setCustomLineHeight(true)
          setLineHeightInput(lineHeight.replace(/px$/, '') || '1.8')
        }}
        onInput={(value) => {
          setLineHeightInput(value)
          const next = Number(value)
          if (Number.isFinite(next) && next > 0) applyLineHeight(String(next))
        }}
        onInputFocus={() => { editingStyle.current = true }}
        onCommit={commitLineHeightInput}
      />
      <button type="button" onClick={clearFormatting} title="清除格式">清除格式</button>
      <span className="rt-divider" />
      <button type="button" onClick={() => block('h1')}>H1</button>
      <button type="button" onClick={() => block('h2')}>H2</button>
      <button type="button" onClick={() => block('h3')}>H3</button>
      <button type="button" onClick={() => block('h4')}>H4</button>
      <button type="button" onClick={() => block('h5')}>H5</button>
      <button type="button" onClick={() => block('paragraph')}>正文</button>
      <button type="button" onClick={toggleQuote} title="引用">引用</button>
      <button type="button" onClick={horizontalRule} title="分割线">分割线</button>
      <button type="button" onClick={() => align('left')} title="左对齐">左对齐</button>
      <button type="button" onClick={() => align('center')} title="居中">居中</button>
      <button type="button" onClick={() => align('right')} title="右对齐">右对齐</button>
      <button type="button" onClick={() => align('justify')} title="两端对齐">两端对齐</button>
      <span className="rt-divider" />
      <button type="button" onClick={() => list('ul')}>• 列表</button>
      <button type="button" onClick={() => list('ol')}>1. 列表</button>
      <button type="button" onClick={() => indent('out')} title="减少缩进">缩进−</button>
      <button type="button" onClick={() => indent('in')} title="增加缩进">缩进＋</button>
      <button type="button" onClick={openLink}>链接</button>
      <span className="rt-divider" />
      <button type="button" onClick={() => setPicker('image')}>图片</button>
      <button type="button" onClick={() => setPicker('gallery')}>图集</button>
      <span className="rt-divider" />
      <button type="button" onClick={() => editor.dispatchCommand(UNDO_COMMAND, undefined)}>撤销</button>
      <button type="button" onClick={() => editor.dispatchCommand(REDO_COMMAND, undefined)}>重做</button>
    </div>
    {linkOpen ? (
      <div className="rt-link-modal" role="dialog" aria-label="编辑链接" onClick={() => setLinkOpen(false)}>
        <div className="rt-link-card" onClick={(e) => e.stopPropagation()}>
          <b>编辑链接</b>
          <label>
            <span>链接地址</span>
            <input
              value={linkUrl}
              placeholder="https://… 或 /about/"
              autoFocus
              onChange={(e) => setLinkUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  applyLink()
                }
              }}
            />
          </label>
          <label className="rt-link-check">
            <input type="checkbox" checked={linkNewTab} onChange={(e) => setLinkNewTab(e.target.checked)} />
            <span>新窗口打开</span>
          </label>
          <div className="rt-link-actions">
            {linkUrl ? <button type="button" className="rt-danger" onClick={removeLink}>取消链接</button> : null}
            <button type="button" onClick={() => setLinkOpen(false)}>取消</button>
            <button type="button" className="rt-done" onClick={applyLink}>确定</button>
          </div>
        </div>
      </div>
    ) : null}
    {picker === 'image' ? (
      <MediaModal
        title="插入图片"
        onClose={() => setPicker(null)}
        onSelect={(item) => {
          let paragraphKey: string | null = null
          if (item.url) editor.update(() => { paragraphKey = $insertImage(item.url as string, item.alt || '') })
          setPicker(null)
          focusParagraph(paragraphKey)
        }}
      />
    ) : null}
    {picker === 'gallery' ? (
      <MediaModal
        title="插入图集（可多选）"
        multiple
        onClose={() => setPicker(null)}
        onSelectMany={(items) => {
          const images = items
            .filter((item) => item.url)
            .map((item) => ({ src: item.url as string, alt: item.alt || '' }))
          let paragraphKey: string | null = null
          if (images.length) {
            editor.update(() => { paragraphKey = $insertImageRow(images) })
          }
          setPicker(null)
          focusParagraph(paragraphKey)
        }}
      />
    ) : null}
    </>
  )
}

function lineHeightIn(node: LexicalNode): string {
  let value = ''
  const walk = (current: LexicalNode): boolean => {
    if ($isTextNode(current)) {
      const match = /(?:^|;)\s*line-height\s*:\s*([^;]+)/i.exec(current.getStyle())
      if (match) {
        value = match[1].trim()
        return true
      }
    }
    if ($isElementNode(current)) {
      for (const child of current.getChildren()) {
        if (walk(child)) return true
      }
    }
    return false
  }
  walk(node)
  return value
}

function applyLineHeightToDom(editor: LexicalEditor, node: LexicalNode) {
  if ($isParagraphNode(node) || $isHeadingNode(node) || $isQuoteNode(node) || $isListItemNode(node)) {
    const element = editor.getElementByKey(node.getKey())
    if (element) {
      const value = lineHeightIn(node)
      if (value) element.style.lineHeight = value
      else element.style.removeProperty('line-height')
    }
  }
  if ($isElementNode(node)) {
    for (const child of node.getChildren()) applyLineHeightToDom(editor, child)
  }
}

/** 行距是块级样式：把选中文字上的 line-height 同步到段落/标题/列表项本身。 */
function LineHeightPlugin() {
  const [editor] = useLexicalComposerContext()
  useEffect(() => {
    const apply = () => {
      editor.getEditorState().read(() => {
        applyLineHeightToDom(editor, $getRoot())
      })
    }
    apply()
    return editor.registerUpdateListener(apply)
  }, [editor])
  return null
}

/** 兼容 Payload 旧链接格式（fields.url）与 Lexical LinkNode 格式（url）。 */
function normalizeLinks(value: any): any {
  if (!value || typeof value !== 'object') return value
  const node = { ...value }
  if (node.root && typeof node.root === 'object') node.root = normalizeLinks(node.root)
  if (node.type === 'link' && !node.url && node.fields?.url) {
    node.url = node.fields.url
    node.target = node.fields.newTab ? '_blank' : (node.target ?? null)
    node.rel = node.fields.newTab ? 'noopener noreferrer' : (node.rel ?? null)
  }
  if (Array.isArray(node.children)) node.children = node.children.map(normalizeLinks)
  return node
}

const EMPTY_STATE = {
  root: {
    type: 'root', version: 1, direction: null, format: '', indent: 0,
    children: [{
      type: 'paragraph', version: 1, direction: null, format: '', indent: 0, textFormat: 0, children: [],
    }],
  },
}

/** 表单被整体重置（如“恢复到已发布版本”）时，把外部值同步回编辑器，避免旧内容覆盖新内容。 */
function ValueSyncPlugin({ value }: { value: unknown }) {
  const [editor] = useLexicalComposerContext()
  useEffect(() => {
    const next = value && typeof value === 'object' ? normalizeLinks(value) : EMPTY_STATE
    const current = editor.getEditorState().toJSON()
    if (JSON.stringify(next) === JSON.stringify(current)) return
    editor.setEditorState(editor.parseEditorState(JSON.stringify(next)))
  }, [editor, value])
  return null
}

function Editor({
  value,
  onChange,
}: {
  value: unknown
  onChange: (value: unknown) => void
}) {
  const initialConfig = useMemo(() => ({
    namespace: 'zhonghui-rich-text',
    nodes: [HeadingNode, QuoteNode, ListNode, ListItemNode, LinkNode, AutoLinkNode, ImageRowNode, ImageNode, HorizontalRuleNode],
    onError: (error: Error) => { throw error },
    editorState: value && typeof value === 'object' ? JSON.stringify(normalizeLinks(value)) : undefined,
    theme: {
      paragraph: 'rt-p',
      heading: { h1: 'rt-h1', h2: 'rt-h2', h3: 'rt-h3', h4: 'rt-h4', h5: 'rt-h5' },
      quote: 'rt-quote',
      hr: 'rt-hr',
      text: { bold: 'rt-bold', italic: 'rt-italic', underline: 'rt-underline', strikethrough: 'rt-strike', code: 'rt-inline-code', subscript: 'rt-sub', superscript: 'rt-sup' },
      list: { ul: 'rt-ul', ol: 'rt-ol', listitem: 'rt-li' },
      link: 'rt-link',
    },
  }), [])

  return (
    <div className="rt-shell">
      <LexicalComposer initialConfig={initialConfig}>
        <Toolbar />
        <RichTextPlugin
          contentEditable={<ContentEditable className="rt-content" />}
          placeholder={<div className="rt-placeholder">在这里编辑富文本内容…</div>}
          ErrorBoundary={({ children }) => <>{children}</>}
        />
        <ValueSyncPlugin value={value} />
        <LineHeightPlugin />
        <HistoryPlugin />
        <ListPlugin />
        <LinkPlugin />
        <OnChangePlugin
          onChange={(editorState) => {
            const next = editorState.toJSON()
            if (JSON.stringify(next) !== JSON.stringify(value)) onChange(next)
          }}
        />
      </LexicalComposer>
    </div>
  )
}

export default function RichTextControl({
  label,
  value,
  onChange,
  inline = false,
}: {
  label: string
  value: unknown
  onChange: (value: unknown) => void
  inline?: boolean
}) {
  const [open, setOpen] = useState(false)

  if (inline) {
    return (
      <div className="ed-ctl rt-control rt-inline">
        <span>{label}</span>
        <Editor value={value} onChange={onChange} />
      </div>
    )
  }

  return (
    <div className="ed-ctl rt-control">
      <span>{label}</span>
      <button type="button" className="rt-open" onClick={() => setOpen(true)}>
        {value ? '编辑正文' : '填写正文'}
      </button>
      <span className="rt-state">{value ? '已填写富文本内容' : '尚未填写内容'}</span>
      {open ? (
        <div className="ed-modal rt-modal" onClick={() => setOpen(false)}>
          <div className="ed-modal-body rt-modal-body" onClick={(e) => e.stopPropagation()}>
            <div className="ed-modal-head">
              <b>编辑正文</b>
              <button type="button" onClick={() => setOpen(false)}>✕</button>
            </div>
            <Editor value={value} onChange={onChange} />
            <div className="rt-modal-actions">
              <button type="button" className="rt-done" onClick={() => setOpen(false)}>完成</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
