// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import PageEditor from '../PageEditor'
import * as api from '../api'

vi.mock('../api', () => ({
  getPage: vi.fn(),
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
    expect(api.savePage.mock.calls[0][0]).toBe(1)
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
