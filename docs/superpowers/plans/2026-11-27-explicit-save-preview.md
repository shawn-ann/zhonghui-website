# 页面编辑器显式保存 + 预览提示 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 页面编辑只在点击「保存」时写回草稿；点「预览」时若有未保存修改，先询问是否保存。

**Architecture:** 保持现有 `PageEditor` 单组件结构，移除 `update()` 中的 800ms 防抖，把写库收敛到「保存」按钮与预览确认后的保存；预览标签页在点击时同步打开，避免 `await` 后被浏览器拦截。

**Tech Stack:** React 19、Next.js 16、Vitest + @testing-library/react、Payload REST API。

**Spec:** `docs/superpowers/specs/2026-11-27-explicit-save-preview-design.md`

## Global Constraints

- 只保存草稿：`PATCH /api/pages/:id?draft=true`，`_status: 'draft'`。
- 不改预览页的数据来源，仍读取数据库 draft。
- 本期不做「恢复到已发布版本」、不做关闭前提醒、不做未保存内容预览。
- 已发布静态站只在「发布」后重建，本次改动不得触发额外重建。

## Review Focus

- 浏览器拦截弹窗：`window.open` 返回 `null` 时仍应能打开预览，不能抛错。
- 预览确认后保存失败：空白标签页要关闭，显示错误提示，不导航到预览。
- 保存进行中继续编辑：保存完成后必须仍显示「未保存」。
- 预览确认框点取消：不写库，但仍打开预览（显示上次保存的草稿）。
- 无未保存修改时点预览：只调用一次 `window.open`，不弹确认框。

---

### Task 1: 移除自动保存

**Files:**
- Modify: `cms/src/editor/PageEditor.tsx:32-73,127-140,163-168,170-201`
- Test: `cms/src/editor/__tests__/page-editor-save.test.tsx`

**Interfaces:**
- Consumes: `savePage(id, data)` from `../api`（现有签名）。
- Produces: `update(blocks: Block[]): void` 只更新内存；`saveNow(): void` 是唯一写库入口。

- [ ] **Step 1: Write the failing tests**

Create `cms/src/editor/__tests__/page-editor-save.test.tsx`:

```tsx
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd cms && npx vitest run src/editor/__tests__/page-editor-save.test.tsx`
Expected: FAIL — 第一条测试在 1000ms 后发现 `savePage` 已被自动调用。

- [ ] **Step 3: Implement the change in `cms/src/editor/PageEditor.tsx`**

- 删除 `const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)`。
- 卸载清理 effect 只保留 `clearTimeout(toastTimer.current)`。
- `update()` 改为：

```ts
const update = useCallback((blocks: Block[]) => {
  setDoc((d) => {
    if (!d) return d
    editVersion.current += 1
    setDirty(true)
    return { ...d, blocks }
  })
}, [])
```

- 删除 `saveNow` 与 `publishNow` 中的 `clearTimeout(timer.current)`。
- `persist` 与 `editVersion` 版本校验保持不变。

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd cms && npx vitest run src/editor/__tests__/page-editor-save.test.tsx`
Expected: PASS（3 tests）。

- [ ] **Step 5: Commit**

```bash
git add cms/src/editor/PageEditor.tsx cms/src/editor/__tests__/page-editor-save.test.tsx
git commit -m "fix(editor): save page drafts only on explicit save"
```

---

### Task 2: 预览前提示保存

**Files:**
- Modify: `cms/src/editor/PageEditor.tsx:163-220`
- Test: `cms/src/editor/__tests__/page-editor-save.test.tsx`

**Interfaces:**
- Consumes: Task 1 的 `dirty`、`persist(doc, version)`、`editVersion`、`notify(kind, text)`。
- Produces: `previewNow(): void`，传给 `<TopBar onPreview={previewNow} />`。

- [ ] **Step 1: Write the failing tests**

在 `page-editor-save.test.tsx` 追加：

```tsx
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

  it('saves first when the user confirms', async () => {
    const win = mockPreviewWindow()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await renderAndEdit()
    fireEvent.click(screen.getByText('预览'))
    await waitFor(() => expect(api.savePage).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(win.location.href).toContain('/preview/pages/1'))
  })

  it('opens preview without saving when the user cancels', async () => {
    const win = mockPreviewWindow()
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    await renderAndEdit()
    fireEvent.click(screen.getByText('预览'))
    await waitFor(() => expect(win.location.href).toContain('/preview/pages/1'))
    expect(api.savePage).not.toHaveBeenCalled()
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
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    await renderAndEdit()
    fireEvent.click(screen.getByText('预览'))
    await waitFor(() => expect(open).toHaveBeenCalledTimes(2))
    expect(String(open.mock.calls[1][0])).toContain('/preview/pages/1')
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd cms && npx vitest run src/editor/__tests__/page-editor-save.test.tsx`
Expected: FAIL — 预览按钮仍直接 `window.open`，`confirm` 未被调用，取消场景仍会保存。

- [ ] **Step 3: Implement `previewNow` in `cms/src/editor/PageEditor.tsx`**

在 `saveNow` 之后新增，并替换 `TopBar` 的 `onPreview`：

```ts
const previewNow = useCallback(() => {
  if (!doc) return
  const url = `/preview/pages/${id}?t=${Date.now()}`
  if (!dirty) {
    window.open(url, '_blank')
    return
  }
  const win = window.open('', '_blank')
  const navigate = () => {
    if (win) win.location.href = url
    else window.open(url, '_blank')
  }
  if (!window.confirm('有未保存的修改，是否先保存再预览？')) {
    navigate()
    return
  }
  persist(doc, editVersion.current)
    .then(navigate)
    .catch((e) => {
      win?.close()
      notify('error', `保存失败：${e instanceof Error ? e.message : '未知错误'}`)
    })
}, [doc, dirty, id, notify, persist])
```

`<TopBar ... onPreview={previewNow} />`。

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd cms && npx vitest run src/editor/__tests__/page-editor-save.test.tsx`
Expected: PASS（8 tests）。

- [ ] **Step 5: Run typecheck**

Run: `cd cms && npx tsc --noEmit`
Expected: 无输出、退出码 0。

- [ ] **Step 6: Commit**

```bash
git add cms/src/editor/PageEditor.tsx cms/src/editor/__tests__/page-editor-save.test.tsx
git commit -m "feat(editor): prompt to save before previewing unsaved changes"
```

---

### Task 3: 更新文档

**Files:**
- Modify: `docs/superpowers/specs/2026-10-16-visual-editor-design.md:86-88`

- [ ] **Step 1: Update the save/preview description**

将：
```md
- **保存草稿**：编辑防抖写回 Payload draft（`_status=draft`）。
```
改为：
```md
- **保存草稿**：只有点击「保存」时才写回 Payload draft（`_status=draft`）；编辑过程仅保存在内存。
- **预览**：若有未保存修改，先询问是否保存；取消则预览上次保存的草稿。
```

- [ ] **Step 2: Commit**

```bash
git add docs/superpowers/specs/2026-10-16-visual-editor-design.md
git commit -m "docs(editor): document explicit save and preview prompt"
```
