'use client'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import './editor.css'
import StructureTree from './StructureTree'
import Canvas from './Canvas'
import PropertyPanel from './PropertyPanel'
import TopBar from './TopBar'
import { BLOCKS, makeDefaultBlock, type DefaultMedia } from './blocks'
import { getPage, getPublishedPage, savePage, publishPage, listMedia, listPages, listCases, getSiteConfig, getBuildStatus, triggerRebuild, type MediaItem, type PageSummary, type CaseSummary, type BuildStatus } from './api'
import {
  addBlock, ensureIds, moveBlock, newId,
  findPath, getAtPath, updateAtPath, removeAtPath, insertInto,
  blockChildren, withChildren, childPath, moveChild,
} from './state'
import { editorToPayloadBlocks } from './map'
import { validateEditorDoc } from './validate'
import type { EditorDoc, Block } from './types'
import type { SiteConfig } from '../render/types'
import { clampColumns, normalizeColumnRatio } from '../render/columnRatio'
import { convertGridLayout, resizeRowCells } from './gridLayout'

export default function PageEditor({ id }: { id: number | string }) {
  const [doc, setDoc] = useState<EditorDoc | null>(null)
  const [selectedId, setSelectedId] = useState<string>()
  const [dirty, setDirty] = useState(false)
  const [pages, setPages] = useState<PageSummary[]>([])
  const [cases, setCases] = useState<CaseSummary[]>([])
  const [site, setSite] = useState<SiteConfig>()
  const [build, setBuild] = useState<BuildStatus>()
  const [publishing, setPublishing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const buildRef = useRef<BuildStatus | undefined>(undefined)
  const pollTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const urlToId = useRef<Map<string, number | string>>(new Map())
  const defaults = useRef<DefaultMedia>({})
  const editVersion = useRef(0)
  const savingRef = useRef(false)
  const restoringRef = useRef(false)
  const previewChannel = useRef<BroadcastChannel | null>(null)

  useEffect(() => {
    getPage(id).then((d) => setDoc({ ...d, blocks: ensureIds(d.blocks) }))
    listPages().then(setPages).catch(() => {})
    listCases().then(setCases).catch(() => {})
    getSiteConfig().then(setSite).catch(() => {})
    listMedia()
      .then((items) => {
        for (const m of items) if (m.url) urlToId.current.set(m.url, m.id)
        const sys = items.filter((m) => m.url && m.alt?.startsWith('sys-default-'))
        const images = sys
          .filter((m) => m.alt?.startsWith('sys-default-image'))
          .map((m) => m.url as string)
        const icon = sys.find((m) => m.alt === 'sys-default-icon')?.url
        const fallbackImage = items.find((m) => m.url && !/\.svg(\?|$)/i.test(m.url))?.url
        const fallbackIcon = items.find((m) => m.url && /\.svg(\?|$)/i.test(m.url))?.url
        defaults.current = {
          image: images[0] ?? fallbackImage,
          images,
          icon: icon ?? fallbackIcon,
        }
      })
      .catch(() => {})
  }, [id])

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return
    previewChannel.current = new BroadcastChannel('zhonghui-preview')
    return () => previewChannel.current?.close()
  }, [])

  useEffect(() => () => {
    clearTimeout(toastTimer.current)
  }, [])

  const notify = useCallback((kind: 'success' | 'error', text: string) => {
    setToast({ kind, text })
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), kind === 'error' ? 8000 : 3500)
  }, [])

  const applyBuild = useCallback((s: BuildStatus) => {
    const prev = buildRef.current
    if (prev?.status === 'building' && s.status === 'success') notify('success', '发布成功')
    else if (prev?.status === 'building' && s.status === 'error') {
      notify('error', s.error ? `发布失败：${s.error}` : '发布失败')
    }
    buildRef.current = s
    setBuild(s)
  }, [notify])

  const pollBuild = useCallback(() => {
    const tick = async () => {
      try {
        const s = await getBuildStatus()
        applyBuild(s)
        if (s.status === 'building') pollTimer.current = setTimeout(tick, 1000)
      } catch { /* keep last status */ }
    }
    clearTimeout(pollTimer.current)
    pollTimer.current = setTimeout(tick, 1000)
  }, [applyBuild])

  useEffect(() => {
    getBuildStatus()
      .then((s) => {
        buildRef.current = s
        setBuild(s)
        if (s.status === 'building') pollBuild()
      })
      .catch(() => {})
    return () => clearTimeout(pollTimer.current)
  }, [pollBuild])

  const persist = useCallback(
    (d: EditorDoc, version?: number) => {
      const invalid = validateEditorDoc(d)
      if (invalid) return Promise.reject(new Error(invalid))
      return savePage(id, {
        title: d.title,
        route: d.route,
        blocks: editorToPayloadBlocks(d.blocks, urlToId.current),
      }).then(() => {
        previewChannel.current?.postMessage({ type: 'page-saved', id })
        if (version === undefined || version === editVersion.current) setDirty(false)
      })
    },
    [id],
  )

  const persistSafely = useCallback((d: EditorDoc, version?: number) => {
    savingRef.current = true
    setSaving(true)
    return persist(d, version).finally(() => {
      savingRef.current = false
      setSaving(false)
    })
  }, [persist])

  const update = useCallback((blocks: Block[]) => {
    setDoc((d) => {
      if (!d) return d
      editVersion.current += 1
      setDirty(true)
      return { ...d, blocks }
    })
  }, [])

  const onPickMedia = useCallback((item: MediaItem) => {
    if (item.url) urlToId.current.set(item.url, item.id)
  }, [])

  if (!doc) return <div className="ed-loading">加载中…</div>
  const selectedPath = selectedId ? findPath(doc.blocks, selectedId) : null
  const selected = selectedPath ? getAtPath(doc.blocks, selectedPath) : undefined
  const selectedLabel = selected ? BLOCKS[selected.type]?.label : undefined

  const deleteBlock = (bid: string) => {
    const p = findPath(doc.blocks, bid)
    if (p) update(removeAtPath(doc.blocks, p))
  }

  const addSection = () => {
    const block = { ...BLOCKS.section.defaults(), _id: newId() } as Block
    const index = selectedPath ? selectedPath[0] + 1 : doc.blocks.length
    update(addBlock(doc.blocks, block, index))
    setSelectedId(block._id)
  }

  const saveNow = () => {
    if (savingRef.current || restoringRef.current) return
    persistSafely(doc, editVersion.current)
      .then(() => notify('success', '保存成功'))
      .catch((e) => notify('error', `保存失败：${e instanceof Error ? e.message : '未知错误'}`))
  }

  const previewNow = () => {
    if (!doc) return
    if (savingRef.current || restoringRef.current) {
      notify('error', restoringRef.current ? '正在恢复，请稍候再预览' : '正在保存，请稍候再预览')
      return
    }
    const url = `/preview/pages/${id}?t=${Date.now()}`
    if (!dirty) {
      window.open(url, '_blank')
      return
    }
    if (!window.confirm('有未保存的修改，是否先保存再预览？')) {
      window.open(url, '_blank')
      return
    }
    const win = window.open('', '_blank')
    const navigate = () => {
      if (win) win.location.href = url
      else window.open(url, '_blank')
    }
    persistSafely(doc, editVersion.current)
      .then(navigate)
      .catch((e) => {
        win?.close()
        notify('error', `保存失败：${e instanceof Error ? e.message : '未知错误'}`)
      })
  }

  const publishNow = () => {
    if (publishing || build?.status === 'building' || savingRef.current || restoringRef.current) return
    if (dirty && !window.confirm('有未保存的修改，发布将同时保存并发布当前内容，是否继续？')) return
    const invalid = validateEditorDoc(doc)
    if (invalid) {
      notify('error', invalid)
      return
    }
    const version = editVersion.current
    setPublishing(true)
    publishPage(id, {
      title: doc.title,
      route: doc.route,
      blocks: editorToPayloadBlocks(doc.blocks, urlToId.current),
    })
      .then(async () => {
        setDoc((d) => (d ? { ...d, _status: 'published' } : d))
        if (version === editVersion.current) setDirty(false)
        try {
          const s = await triggerRebuild()
          applyBuild(s)
          if (s.status === 'building') pollBuild()
        } catch (e) {
          const error = e instanceof Error ? e.message : '触发构建失败'
          const failed: BuildStatus = { status: 'error', error }
          buildRef.current = failed
          setBuild(failed)
          notify('error', `发布失败：${error}`)
        }
      })
      .catch((e) => {
        const error = e instanceof Error ? e.message : '发布失败'
        const failed: BuildStatus = { status: 'error', error }
        buildRef.current = failed
        setBuild(failed)
        notify('error', `发布失败：${error}`)
      })
      .finally(() => setPublishing(false))
  }

  const restorePublished = async () => {
    if (restoringRef.current || savingRef.current || publishing) return
    if (!window.confirm('恢复到当前已发布版本？当前草稿内容将被覆盖。')) return
    const version = editVersion.current
    restoringRef.current = true
    setRestoring(true)
    let written = false
    try {
      const published = await getPublishedPage(id)
      if (published._status && published._status !== 'published') {
        throw new Error('该页面还没有已发布版本')
      }
      savingRef.current = true
      setSaving(true)
      try {
        await persist(published, version)
      } finally {
        savingRef.current = false
        setSaving(false)
      }
      written = true
      if (version !== editVersion.current) {
        notify('success', '已恢复发布版本；恢复期间的修改仍在编辑器中，请确认后保存')
        return
      }
      const next = await getPage(id)
      setDoc({ ...next, blocks: ensureIds(next.blocks) })
      setDirty(false)
      notify('success', '已恢复到发布版本，尚未上线，请预览后发布')
    } catch (e) {
      if (written) {
        setDirty(true)
        notify('error', '已写入草稿，但重新加载失败，请刷新页面')
      } else {
        notify('error', `恢复失败：${e instanceof Error ? e.message : '未知错误'}`)
      }
    } finally {
      restoringRef.current = false
      setRestoring(false)
    }
  }

  return (
    <div className="ed-root">
      {toast ? (
        <div className={`ed-toast is-${toast.kind}`} role="status" aria-live="polite">
          {toast.text}
        </div>
      ) : null}
      <TopBar
        id={id}
        title={doc.title}
        status={doc._status}
        dirty={dirty}
        build={build}
        publishing={publishing}
        saving={saving}
        restoring={restoring}
        onRestore={restorePublished}
        onPreview={previewNow}
        onSave={saveNow}
        onPublish={publishNow}
      />
      <div className="ed-body">
        <div className="ed-left">
          <StructureTree
            blocks={doc.blocks}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onSelectRoot={() => setSelectedId(undefined)}
            onDelete={deleteBlock}
            onMove={(parentId, index, dir) => {
              if (!parentId) { update(moveChild(doc.blocks, index, dir)); return }
              const p = findPath(doc.blocks, parentId)
              const parent = p ? getAtPath(doc.blocks, p) : undefined
              if (!p || !parent) return
              update(updateAtPath(doc.blocks, p, withChildren(parent, moveChild(blockChildren(parent), index, dir))))
            }}
            onAddSection={addSection}
          />
        </div>
        <Canvas
          doc={doc}
          selectedId={selectedId}
          selectedLabel={selectedLabel}
          onSelect={setSelectedId}
          onEditField={(bid, field, value) => {
            const p = findPath(doc.blocks, bid)
            const block = p ? getAtPath(doc.blocks, p) : undefined
            if (p && block) update(updateAtPath(doc.blocks, p, { ...block, [field]: value } as Block))
          }}
          onReorder={(from, to) => update(moveBlock(doc.blocks, from, to))}
          site={site}
          onDelete={deleteBlock}
        />
        <PropertyPanel
          block={selected}
          pages={pages}
          cases={cases}
          onPatch={(values) => {
            if (selectedPath && selected) {
              update(updateAtPath(doc.blocks, selectedPath, { ...selected, ...values } as Block))
            }
          }}
          onPickMedia={onPickMedia}
          onSelectChild={setSelectedId}
          onChange={(key, value) => {
            if (!selectedPath || !selected) return
            if (selected.type === 'grid' && key === 'layout') {
              update(updateAtPath(doc.blocks, selectedPath, convertGridLayout(selected, value === 'rows' ? 'rows' : 'flow')))
              return
            }
            if (selected.type === 'gridRow' && key === 'columns') {
              update(updateAtPath(doc.blocks, selectedPath, resizeRowCells(selected, Number(value))))
              return
            }
            if (selected.type === 'grid' && key === 'columns' && selected.layout !== 'rows') {
              const columns = clampColumns(value)
              update(updateAtPath(doc.blocks, selectedPath, {
                ...selected,
                columns,
                columnRatio: normalizeColumnRatio(selected.columnRatio, columns),
              } as Block))
              return
            }
            update(updateAtPath(doc.blocks, selectedPath, { ...selected, [key]: value } as Block))
          }}
          onAddChild={(type) => {
            if (!selectedPath) return
            const block = { ...makeDefaultBlock(type, defaults.current), _id: newId() } as Block
            update(insertInto(doc.blocks, selectedPath, block))
            setSelectedId(block._id)
          }}
          onRemoveChild={(index) => {
            if (selectedPath && selected) update(removeAtPath(doc.blocks, childPath(selectedPath, selected, index)))
          }}
          onMoveChild={(index, dir) => {
            if (selectedPath && selected) {
              const next = moveChild(blockChildren(selected), index, dir)
              update(updateAtPath(doc.blocks, selectedPath, withChildren(selected, next)))
            }
          }}
        />
      </div>
    </div>
  )
}
