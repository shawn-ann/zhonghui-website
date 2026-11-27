# 页面路由与 URL 别名校验 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 页面路由只允许安全字符；分类与文章的 URL 别名统一允许小写字母、数字、`-`、`_`，服务端与后台界面都校验。

**Architecture:** 新增共享 `validatePageRoute`，由 Payload 字段和页面列表弹窗复用；分类/文章共用的 `validateCaseSlug` 扩展下划线。校验只做拒绝，不自动改写内容。

**Tech Stack:** Payload 3、Next.js 16、React 19、Vitest。

**Spec:** `docs/superpowers/specs/2026-11-27-url-validation-design.md`

## Global Constraints

- 页面路由：必须以 `/` 开头和结尾，根路径 `/` 允许；分段只允许 `a-z0-9_-`；不允许空分段。
- 分类/文章 slug：只允许 `a-z0-9_-`；保留字 `page`、`blog` 仍禁用。
- 不自动转换大小写、不替换非法字符、不修改已有数据。
- 错误文案必须直接说明允许的字符。

## Review Focus

- 根路径 `/`：必须通过，不能被当成空分段。
- 连续斜杠 `/a//b/`：必须拒绝，不能静默压缩。
- 统一分隔符与非法字符：大写、中文、空格、`?`、`#`、`%`、`.`、`&` 都要拒绝。
- 客户端规范化后再校验：页面列表里输入 `about` 会补成 `/about/` 并通过，输入 `/About/` 必须提示错误。
- 分类与文章共用校验：新增下划线后，旧规则用例与保留字行为不能回归。

---

### Task 1: 页面路由校验

**Files:**
- Create: `cms/src/lib/pageRoute.ts`
- Test: `cms/src/lib/__tests__/pageRoute.test.ts`
- Test: `cms/src/collections/__tests__/pagesConfig.test.ts`
- Modify: `cms/src/collections/Pages.ts:36-44`
- Modify: `cms/src/components/PagesListView.tsx:1-10,62-67,285-293`
- Modify: `cms/docs/user-guide/03-pages.md:6`

**Interfaces:**
- Produces: `validatePageRoute(value: unknown): true | string`。成功返回 `true`，失败返回中文错误文案。

- [ ] **Step 1: Write the failing tests**

Create `cms/src/lib/__tests__/pageRoute.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { validatePageRoute } from '../pageRoute'
import { normalizePageRoute } from '../../components/pageCopy'

const ILLEGAL = '路由只能使用小写字母、数字、-、_，分段之间用 / 分隔'

describe('validatePageRoute', () => {
  it('accepts root and safe nested routes', () => {
    for (const route of ['/', '/about/', '/study-abroad/', '/study_abroad/', '/study-abroad_2026/', '/a/b-c_d2/']) {
      expect(validatePageRoute(route)).toBe(true)
    }
  })

  it('requires leading and trailing slashes', () => {
    expect(validatePageRoute('about')).toBe('路由必须以 / 开头并以 / 结尾')
    expect(validatePageRoute('/about')).toBe('路由必须以 / 开头并以 / 结尾')
  })

  it('rejects illegal characters', () => {
    for (const route of ['/About/', '/a b/', '/中文/', '/a?b/', '/a#b/', '/a%b/', '/a.b/', '/a&b/']) {
      expect(validatePageRoute(route)).toBe(ILLEGAL)
    }
  })

  it('rejects empty segments and empty values', () => {
    expect(validatePageRoute('/a//b/')).toBe(ILLEGAL)
    expect(validatePageRoute('')).toBe('路由必填')
    expect(validatePageRoute(undefined)).toBe('路由必填')
  })

  it('validates list-view input after normalization', () => {
    expect(validatePageRoute(normalizePageRoute('about'))).toBe(true)
    expect(validatePageRoute(normalizePageRoute('/About/'))).toBe(ILLEGAL)
  })
})
```

Create `cms/src/collections/__tests__/pagesConfig.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { Pages } from '../Pages'

const routeField = Pages.fields.find((f) => 'name' in f && f.name === 'route') as any

describe('Pages route validation', () => {
  it('uses the shared route validator', () => {
    expect(routeField.validate('/about/')).toBe(true)
    expect(routeField.validate('/bad route/')).toBe('路由只能使用小写字母、数字、-、_，分段之间用 / 分隔')
    expect(routeField.validate('/missing-slash')).toBe('路由必须以 / 开头并以 / 结尾')
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd cms && npx vitest run src/lib/__tests__/pageRoute.test.ts src/collections/__tests__/pagesConfig.test.ts`
Expected: FAIL — `pageRoute` 模块不存在；`Pages` 的 route 校验仍只检查 `/` 开头。

- [ ] **Step 3: Implement `validatePageRoute` and wire it in**

Create `cms/src/lib/pageRoute.ts`:

```ts
export const PAGE_ROUTE_SEGMENT = /^[a-z0-9_-]+$/

export function validatePageRoute(value: unknown): true | string {
  const raw = typeof value === 'string' ? value.trim() : ''
  if (!raw) return '路由必填'
  if (!raw.startsWith('/') || !raw.endsWith('/')) return '路由必须以 / 开头并以 / 结尾'
  if (raw === '/') return true
  const segments = raw.slice(1, -1).split('/')
  if (segments.some((segment) => !PAGE_ROUTE_SEGMENT.test(segment))) {
    return '路由只能使用小写字母、数字、-、_，分段之间用 / 分隔'
  }
  return true
}
```

In `cms/src/collections/Pages.ts`, import and replace the route validator:

```ts
import { validatePageRoute } from '../lib/pageRoute'
// ...
validate: (val: unknown) => validatePageRoute(val),
```

In `cms/src/components/PagesListView.tsx`, import `validatePageRoute` from `../lib/pageRoute`, and after `const route = normalizePageRoute(modal.route)`:

```ts
const routeError = validatePageRoute(route)
if (routeError !== true) { notify('error', routeError); return }
```

Update the route input hint:

```tsx
<small>仅小写字母、数字、-、_；以 / 开头，保存时自动补齐结尾 /。</small>
```

Update `cms/docs/user-guide/03-pages.md` line 6 to state the allowed characters.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd cms && npx vitest run src/lib/__tests__/pageRoute.test.ts src/collections/__tests__/pagesConfig.test.ts`
Expected: PASS（2 files）。

- [ ] **Step 5: Commit**

```bash
git add cms/src/lib/pageRoute.ts cms/src/lib/__tests__/pageRoute.test.ts cms/src/collections/Pages.ts cms/src/collections/__tests__/pagesConfig.test.ts cms/src/components/PagesListView.tsx cms/docs/user-guide/03-pages.md
git commit -m "feat(editor): validate page routes against safe characters"
```

---

### Task 2: 分类与文章 slug 允许下划线

**Files:**
- Modify: `cms/src/collections/caseSlug.ts:2,13`
- Modify: `cms/src/collections/CaseCategories.ts:13`
- Modify: `cms/src/components/admin/CategoryListView.tsx:92,207`
- Modify: `cms/src/components/admin/SlugField.tsx:46`
- Modify: `cms/src/generate/__tests__/caseSchema.test.ts:6-19`
- Modify: `cms/docs/user-guide/04-articles.md:11,31`
- Generated: `cms/src/payload-types.ts`（Payload 描述变化后重新生成）

**Interfaces:**
- Consumes: 现有 `validateCaseSlug(value, options)` 签名不变。
- Produces: `SLUG_PATTERN = /^[a-z0-9_-]+$/`；错误文案 `slug 只能使用小写字母、数字、连字符和下划线`。

- [ ] **Step 1: Write the failing tests**

Update `cms/src/generate/__tests__/caseSchema.test.ts`:

- 保留并通过：`study-case`、`xiaocao-2025`
- 新增并通过：`study_case`、`study_case_2026`
- 更新非法字符的错误文案断言为：`'slug 只能使用小写字母、数字、连字符和下划线'`
- 保留：`Page`、`中文`、`a b` 失败；`page`/`blog` 保留字失败；空值必填。

- [ ] **Step 2: Run test to verify it fails**

Run: `cd cms && npx vitest run src/generate/__tests__/caseSchema.test.ts`
Expected: FAIL — `study_case` 当前被拒绝，错误文案仍是旧文案。

- [ ] **Step 3: Implement the pattern and copy changes**

`cms/src/collections/caseSlug.ts`:

```ts
export const SLUG_PATTERN = /^[a-z0-9_-]+$/
// ...
if (!SLUG_PATTERN.test(raw)) return 'slug 只能使用小写字母、数字、连字符和下划线'
```

`cms/src/components/admin/CategoryListView.tsx`:

```ts
if (!/^[a-z0-9_-]+$/.test(slug)) { setError('URL 别名只能使用小写字母、数字、连字符和下划线'); return }
```

```tsx
<small>分类链接的最后一段，只能使用小写字母、数字、连字符和下划线。</small>
```

`cms/src/collections/CaseCategories.ts` description:

```ts
admin: { description: '分类链接的最后一段，只能使用小写字母、数字、连字符和下划线，如 study-case' },
```

`cms/src/components/admin/SlugField.tsx` hint:

```tsx
<div className="field-description">只能使用小写字母、数字、连字符和下划线；发布后修改会自动生成旧链接跳转。</div>
```

Update `cms/docs/user-guide/04-articles.md` lines 11 and 31 to mention 下划线.

If `cms/src/payload-types.ts` still has the old description, regenerate it with `cd cms && npm run generate:types` and commit the generated change.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd cms && npx vitest run src/generate/__tests__/caseSchema.test.ts`
Expected: PASS。

- [ ] **Step 5: Run the full suite and typecheck**

Run: `cd cms && npx vitest run && npx tsc --noEmit`
Expected: 全部通过，`tsc` 退出码 0。

- [ ] **Step 6: Commit**

```bash
git add cms/src/collections/caseSlug.ts cms/src/collections/CaseCategories.ts cms/src/components/admin/CategoryListView.tsx cms/src/components/admin/SlugField.tsx cms/src/generate/__tests__/caseSchema.test.ts cms/docs/user-guide/04-articles.md cms/src/payload-types.ts
git commit -m "feat(cms): allow underscores in category and article slugs"
```
