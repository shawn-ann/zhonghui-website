# 恢复当前已发布版本 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 页面编辑器增加「恢复发布版」按钮，把当前页面内容恢复为线上已发布版本（写成草稿，不直接上线）。

**Architecture:** 复用现有 Payload 草稿接口：读取 `draft=false` 的已发布文档，再通过 `savePage` 写回草稿，随后重新加载编辑器。恢复过程复用 `savingRef` 防并发，并单独用 `restoring` 状态禁用按钮。

**Tech Stack:** React 19、Next.js 16、Payload REST API、Vitest + @testing-library/react。

**Spec:** `docs/superpowers/specs/2026-11-27-restore-published-version-design.md`

## Global Constraints

- 只写草稿，不改变线上已发布版本，不触发静态站重建。
- 恢复前必须二次确认；取消时不发任何请求。
- 从未发布或读/写失败时提示错误，编辑器内容保持不变。
- 不做历史版本列表、不做恢复后自动发布。

## Review Focus

- 从未发布的页面：读取已发布内容失败时给出提示，不能把当前草稿当成“已发布版本”写回。
- 恢复成功后：编辑器显示已发布内容，且「未保存」消失。
- 恢复过程中保存失败：编辑器保持原内容，提示错误，按钮恢复可用。
- 恢复与保存/发布并发：恢复期间保存/发布/再次恢复都被阻止。
- 路由被占用导致写回校验失败：显示 Payload 错误，不改编辑器。

---

### Task 1: 恢复发布版按钮与流程

**Files:**
- Modify: `cms/src/editor/api.ts:30-40`
- Modify: `cms/src/editor/PageEditor.tsx:24-40,155-230,245-255`
- Modify: `cms/src/editor/TopBar.tsx:5-44`
- Modify: `cms/src/editor/__tests__/api.test.ts:1-15`
- Modify: `cms/src/editor/__tests__/page-editor-save.test.tsx:16-32,50-58`
- Modify: `cms/docs/user-guide/03-pages.md`

**Interfaces:**
- Produces: `getPublishedPage(id: number | string): Promise<EditorDoc>`，读取 `GET /api/pages/:id?draft=false&depth=1`。
- Produces: `restorePublished(): Promise<void>`，由 `TopBar` 的 `onRestore` 调用。
- Produces: `TopBar` 新增 props `restoring?: boolean` 与 `onRestore: () => void`。

- [ ] **Step 1: Write the failing tests**

在 `cms/src/editor/__tests__/api.test.ts` 追加：

```ts
it('getPublishedPage fetches without draft', async () => {
  const fetchMock = vi.fn(async (url: string) => new Response(JSON.stringify({
    doc: { id: 1, title: '已发布', route: '/', _status: 'published', blocks: [] },
  }), { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
  const doc = await getPublishedPage(1)
  expect(fetchMock.mock.calls[0][0]).toBe('/api/pages/1?draft=false&depth=1')
  expect(doc._status).toBe('published')
})
```

同时在 import 中加入 `getPublishedPage`。

在 `cms/src/editor/__tests__/page-editor-save.test.tsx`：

1. 在 `vi.mock('../api', ...)` 的返回对象中加入 `getPublishedPage: vi.fn()`。
2. 在 `beforeEach` 中加入 `vi.mocked(api.getPublishedPage).mockResolvedValue({ ...doc, _status: 'published' } as any)`。
3. 追加：

```tsx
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd cms && npx vitest run src/editor/__tests__/api.test.ts src/editor/__tests__/page-editor-save.test.tsx`
Expected: FAIL — `getPublishedPage` 未定义；页面编辑器没有「恢复发布版」按钮。

- [ ] **Step 3: Implement the API and restore flow**

`cms/src/editor/api.ts`：

```ts
export async function getPublishedPage(id: number | string): Promise<EditorDoc> {
  const res = await fetch(`/api/pages/${id}?draft=false&depth=1`, { credentials: 'include' })
  const data = await j(res)
  return docToEditorDoc((data as { doc?: unknown }).doc ?? data)
}
```

`cms/src/editor/PageEditor.tsx`：

- 新增 `const [restoring, setRestoring] = useState(false)` 与 `const restoringRef = useRef(false)`。
- `saveNow` / `previewNow` / `publishNow` 的并发守卫加入 `restoringRef.current`。
- 新增：

```ts
const restorePublished = async () => {
  if (restoringRef.current || savingRef.current || publishing) return
  if (!window.confirm('恢复到当前已发布版本？当前草稿内容将被覆盖。')) return
  restoringRef.current = true
  setRestoring(true)
  try {
    const published = await getPublishedPage(id)
    if (published._status && published._status !== 'published') {
      throw new Error('该页面还没有已发布版本')
    }
    await persistSafely(published)
    const next = await getPage(id)
    setDoc({ ...next, blocks: ensureIds(next.blocks) })
    setDirty(false)
    notify('success', '已恢复到发布版本')
  } catch (e) {
    notify('error', `恢复失败：${e instanceof Error ? e.message : '未知错误'}`)
  } finally {
    restoringRef.current = false
    setRestoring(false)
  }
}
```

- `persistSafely(published)` 会以草稿写回并通知预览刷新；`published` 的 `_status` 为 `published`，但 `savePage` 固定写入 `_status: 'draft'`。
- 将 `restoring` 与 `restorePublished` 传给 `TopBar`。

`cms/src/editor/TopBar.tsx`：

- props 增加 `restoring?: boolean`、`onRestore: () => void`。
- `busy` 加入 `restoring`。
- 在「保存」左侧新增：

```tsx
<button onClick={onRestore} disabled={saving || restoring} title="用当前已发布版本覆盖草稿">
  恢复发布版
</button>
```

- 「保存」「预览」按钮的 `disabled` 同时考虑 `restoring`。

`cms/docs/user-guide/03-pages.md`：在页面编辑器说明处补一句「恢复发布版：用线上已发布内容覆盖当前草稿」。

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd cms && npx vitest run src/editor/__tests__/api.test.ts src/editor/__tests__/page-editor-save.test.tsx`
Expected: PASS。

- [ ] **Step 5: Run the full suite and typecheck**

Run: `cd cms && npx vitest run && npx tsc --noEmit`
Expected: 全部通过，`tsc` 退出码 0。

- [ ] **Step 6: Commit**

```bash
git add cms/src/editor/api.ts cms/src/editor/PageEditor.tsx cms/src/editor/TopBar.tsx cms/src/editor/__tests__/api.test.ts cms/src/editor/__tests__/page-editor-save.test.tsx cms/docs/user-guide/03-pages.md
git commit -m "feat(editor): restore page draft from the published version"
```
