// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import PageEditor from '../PageEditor'
import * as api from '../api'

vi.mock('../api', () => ({
  getPage: vi.fn(),
  getPublishedPage: vi.fn(),
  savePage: vi.fn(),
  publishPage: vi.fn(),
  listMedia: vi.fn(),
  listPages: vi.fn(),
  listCases: vi.fn(),
  getSiteConfig: vi.fn(),
  getBuildStatus: vi.fn(),
  triggerRebuild: vi.fn(),
}))

const doc = {
  id: 1,
  title: 'T',
  route: '/',
  _status: 'draft' as const,
  blocks: [{ type: 'heading' as const, _id: 'h1', title: '旧标题' }],
}

async function renderAndEdit() {
  render(<PageEditor id={1} />)
  fireEvent.click(await screen.findByText('旧标题'))
  const input = await screen.findByDisplayValue('旧标题')
  fireEvent.change(input, { target: { value: '新标题' } })
  return input
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.getPage).mockResolvedValue(doc as any)
  vi.mocked(api.getPublishedPage).mockResolvedValue({ ...doc, _status: 'published' } as any)
  vi.mocked(api.listPages).mockResolvedValue([])
  vi.mocked(api.listCases).mockResolvedValue([])
  vi.mocked(api.getSiteConfig).mockResolvedValue(undefined as any)
  vi.mocked(api.listMedia).mockResolvedValue([])
  vi.mocked(api.getBuildStatus).mockResolvedValue({ status: 'idle' } as any)
  vi.mocked(api.savePage).mockResolvedValue()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('PageEditor explicit save', () => {
  it('does not save automatically after an edit', async () => {
    await renderAndEdit()
    await new Promise((r) => setTimeout(r, 1000))
    expect(api.savePage).not.toHaveBeenCalled()
  })

  it('saves only after clicking 保存', async () => {
    await renderAndEdit()
    fireEvent.click(screen.getByText('保存'))
    await waitFor(() => expect(api.savePage).toHaveBeenCalledTimes(1))
    expect(vi.mocked(api.savePage).mock.calls[0][0]).toBe(1)
    const blocks = vi.mocked(api.savePage).mock.calls[0][1].blocks as any[]
    expect(blocks[0]).toMatchObject({ blockType: 'heading', title: '新标题' })
  })

  it('ignores repeated save clicks while a save is in flight', async () => {
    vi.mocked(api.savePage).mockImplementation(() => new Promise<void>(() => {}))
    await renderAndEdit()
    const button = screen.getByText('保存')
    fireEvent.click(button)
    fireEvent.click(button)
    await waitFor(() => expect(api.savePage).toHaveBeenCalledTimes(1))
  })

  it('asks before publishing unsaved changes', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(api.publishPage).mockResolvedValue()
    vi.mocked(api.triggerRebuild).mockResolvedValue({ status: 'success' } as any)
    await renderAndEdit()
    fireEvent.click(screen.getByText('发布'))
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('未保存'))
    await waitFor(() => expect(api.publishPage).toHaveBeenCalledTimes(1))
  })

  it('does not publish when the unsaved prompt is cancelled', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    await renderAndEdit()
    fireEvent.click(screen.getByText('发布'))
    expect(api.publishPage).not.toHaveBeenCalled()
    expect(screen.getByText(/未保存/)).toBeTruthy()
  })

  it('publishes without prompting when there are no unsaved changes', async () => {
    const confirm = vi.spyOn(window, 'confirm')
    vi.mocked(api.publishPage).mockResolvedValue()
    vi.mocked(api.triggerRebuild).mockResolvedValue({ status: 'success' } as any)
    render(<PageEditor id={1} />)
    await screen.findByText('旧标题')
    fireEvent.click(screen.getByText('发布'))
    expect(confirm).not.toHaveBeenCalled()
    await waitFor(() => expect(api.publishPage).toHaveBeenCalledTimes(1))
  })

  it('clears unsaved state after publishing', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(api.publishPage).mockResolvedValue()
    vi.mocked(api.triggerRebuild).mockResolvedValue({ status: 'success' } as any)
    await renderAndEdit()
    fireEvent.click(screen.getByText('发布'))
    await waitFor(() => expect(screen.queryByText(/未保存/)).toBeNull())
  })

  it('keeps dirty when editing during publish', async () => {
    let resolvePublish: () => void = () => {}
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(api.publishPage).mockImplementation(
      () => new Promise<void>((resolve) => { resolvePublish = resolve }),
    )
    vi.mocked(api.triggerRebuild).mockResolvedValue({ status: 'success' } as any)
    const input = await renderAndEdit()
    fireEvent.click(screen.getByText('发布'))
    fireEvent.change(input, { target: { value: '发布中又改了' } })
    resolvePublish()
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.getByText(/未保存/)).toBeTruthy()
  })

  it('blocks publishing when a spacing field is negative', async () => {
    const invalid = {
      ...doc,
      blocks: [{ type: 'section' as const, _id: 's6', paddingY: 'lg', paddingCustom: -23, children: [] }],
    }
    vi.mocked(api.getPage).mockResolvedValue(invalid as any)
    render(<PageEditor id={1} />)
    fireEvent.click(await screen.findByText('发布'))
    await waitFor(() => expect(screen.getByText(/自定义上下内边距.*不能小于 0.*-23/)).toBeTruthy())
    expect(api.publishPage).not.toHaveBeenCalled()
  })

  it('keeps dirty when editing during an in-flight save', async () => {
    let resolveSave: () => void = () => {}
    vi.mocked(api.savePage).mockImplementation(
      () => new Promise<void>((resolve) => { resolveSave = resolve }),
    )
    const input = await renderAndEdit()
    fireEvent.click(screen.getByText('保存'))
    await waitFor(() => expect(api.savePage).toHaveBeenCalledTimes(1))
    fireEvent.change(input, { target: { value: '保存中又改了' } })
    resolveSave()
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.getByText(/未保存/)).toBeTruthy()
  })
})

describe('PageEditor preview prompt', () => {
  function mockPreviewWindow() {
    const win = { location: { href: '' }, close: vi.fn() } as any
    vi.spyOn(window, 'open').mockReturnValue(win)
    return win
  }

  it('opens preview directly when there is nothing to save', async () => {
    render(<PageEditor id={1} />)
    await screen.findByText('旧标题')
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const confirm = vi.spyOn(window, 'confirm')
    fireEvent.click(screen.getByText('预览'))
    expect(confirm).not.toHaveBeenCalled()
    expect(open).toHaveBeenCalledTimes(1)
    expect(String(open.mock.calls[0][0])).toContain('/preview/pages/1')
  })

  it('asks before opening the preview tab', async () => {
    const open = vi.spyOn(window, 'open')
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    open.mockReturnValue({ location: { href: '' }, close: vi.fn() } as any)
    await renderAndEdit()
    fireEvent.click(screen.getByText('预览'))
    expect(confirm.mock.invocationCallOrder[0]).toBeLessThan(open.mock.invocationCallOrder[0])
  })

  it('saves first when the user confirms', async () => {
    const win = mockPreviewWindow()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await renderAndEdit()
    fireEvent.click(screen.getByText('预览'))
    await waitFor(() => expect(api.savePage).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(win.location.href).toContain('/preview/pages/1'))
  })

  it('opens preview without saving when the user cancels', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    await renderAndEdit()
    fireEvent.click(screen.getByText('预览'))
    expect(api.savePage).not.toHaveBeenCalled()
    expect(open).toHaveBeenCalledTimes(1)
    expect(String(open.mock.calls[0][0])).toContain('/preview/pages/1')
  })

  it('closes the blank tab and shows an error when saving fails', async () => {
    const win = mockPreviewWindow()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(api.savePage).mockRejectedValue(new Error('boom'))
    await renderAndEdit()
    fireEvent.click(screen.getByText('预览'))
    await waitFor(() => expect(win.close).toHaveBeenCalled())
    expect(win.location.href).toBe('')
    expect(screen.getByText(/保存失败：boom/)).toBeTruthy()
  })

  it('falls back to a normal window.open when the blank tab is blocked', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await renderAndEdit()
    fireEvent.click(screen.getByText('预览'))
    await waitFor(() => expect(api.savePage).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(open).toHaveBeenCalledTimes(2))
    expect(String(open.mock.calls[1][0])).toContain('/preview/pages/1')
  })
})

describe('PageEditor restore published', () => {
  it('restores the published content as a draft', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const published = {
      ...doc,
      _status: 'published' as const,
      blocks: [{ type: 'heading' as const, _id: 'p1', title: '已发布标题' }],
    }
    vi.mocked(api.getPublishedPage).mockResolvedValue(published as any)
    vi.mocked(api.getPage)
      .mockResolvedValueOnce(doc as any)
      .mockResolvedValueOnce(published as any)

    render(<PageEditor id={1} />)
    fireEvent.click(await screen.findByText('旧标题'))
    fireEvent.click(screen.getByText('恢复发布版'))

    await waitFor(() => expect(api.savePage).toHaveBeenCalledTimes(1))
    const saved = vi.mocked(api.savePage).mock.calls[0][1].blocks as any[]
    expect(saved[0]).toMatchObject({ title: '已发布标题' })
    await waitFor(() => expect(screen.getByText('已发布标题')).toBeTruthy())
    expect(screen.queryByText(/未保存/)).toBeNull()
  })

  it('rejects a response that is not published', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(api.getPublishedPage).mockResolvedValue({ ...doc, _status: 'draft' } as any)
    render(<PageEditor id={1} />)
    fireEvent.click(await screen.findByText('旧标题'))
    fireEvent.click(screen.getByText('恢复发布版'))
    await waitFor(() => expect(screen.getByText(/恢复失败：该页面还没有已发布版本/)).toBeTruthy())
    expect(api.savePage).not.toHaveBeenCalled()
  })

  it('keeps the edited content and dirty state when the write fails', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(api.savePage).mockRejectedValue(new Error('route taken'))
    await renderAndEdit()
    fireEvent.click(screen.getByText('恢复发布版'))
    await waitFor(() => expect(screen.getByText(/恢复失败：route taken/)).toBeTruthy())
    expect(screen.getByDisplayValue('新标题')).toBeTruthy()
    expect(screen.getByText(/未保存/)).toBeTruthy()
  })

  it('keeps edits made while the restore is in flight', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    let resolvePublished: (value: any) => void = () => {}
    vi.mocked(api.getPublishedPage).mockImplementation(
      () => new Promise((resolve) => { resolvePublished = resolve }),
    )
    const input = await renderAndEdit()
    fireEvent.click(screen.getByText('恢复发布版'))
    fireEvent.change(input, { target: { value: '恢复期间修改' } })
    resolvePublished({
      ...doc,
      _status: 'published',
      blocks: [{ type: 'heading', _id: 'p1', title: '已发布标题' }],
    })
    await waitFor(() => expect(api.savePage).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.getByText(/恢复期间的修改仍在编辑器中/)).toBeTruthy())
    expect(screen.getByDisplayValue('恢复期间修改')).toBeTruthy()
    expect(screen.getByText(/未保存/)).toBeTruthy()
    expect(api.getPage).toHaveBeenCalledTimes(1)
  })

  it('reports a reload failure without pretending the editor is clean', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(api.getPage)
      .mockResolvedValueOnce(doc as any)
      .mockRejectedValueOnce(new Error('reload failed'))
    await renderAndEdit()
    fireEvent.click(screen.getByText('恢复发布版'))
    await waitFor(() => expect(screen.getByText(/已写入草稿，但重新加载失败/)).toBeTruthy())
    expect(screen.getByText(/未保存/)).toBeTruthy()
  })

  it('ignores save while a restore is in flight', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    let resolvePublished: (value: any) => void = () => {}
    vi.mocked(api.getPublishedPage).mockImplementation(
      () => new Promise((resolve) => { resolvePublished = resolve }),
    )
    render(<PageEditor id={1} />)
    fireEvent.click(await screen.findByText('旧标题'))
    fireEvent.click(screen.getByText('恢复发布版'))
    fireEvent.click(screen.getByText('保存'))
    expect(api.savePage).not.toHaveBeenCalled()
    resolvePublished({ ...doc, _status: 'published' })
    await waitFor(() => expect(api.savePage).toHaveBeenCalledTimes(1))
  })

  it('does nothing when the confirmation is cancelled', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<PageEditor id={1} />)
    fireEvent.click(await screen.findByText('旧标题'))
    fireEvent.click(screen.getByText('恢复发布版'))
    expect(api.getPublishedPage).not.toHaveBeenCalled()
    expect(api.savePage).not.toHaveBeenCalled()
  })

  it('shows an error when the published version cannot be read', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(api.getPublishedPage).mockRejectedValue(new Error('该页面还没有已发布版本'))
    render(<PageEditor id={1} />)
    fireEvent.click(await screen.findByText('旧标题'))
    fireEvent.click(screen.getByText('恢复发布版'))
    await waitFor(() => expect(screen.getByText(/恢复失败：该页面还没有已发布版本/)).toBeTruthy())
    expect(api.savePage).not.toHaveBeenCalled()
  })
})
