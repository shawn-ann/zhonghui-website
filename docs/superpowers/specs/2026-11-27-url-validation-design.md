# 页面路由与分类/文章 URL 别名校验（设计）

## 目标

- 页面「路由」只允许安全字符，避免特殊字符进入静态文件路径。
- 分类管理与文章详情的「URL 别名」使用同一套字符规则。
- 服务端与后台界面都校验，错误提示直接说明允许的字符。

## 规则

### 页面路由 `pages.route`

- 必须以 `/` 开头并以 `/` 结尾；根路径 `/` 允许。
- 使用 `/` 分隔多级路径，例如 `/study-abroad/usa/`。
- 每一段只允许：**小写字母 `a-z`、数字 `0-9`、`-`、`_`**。
- 不允许大写字母、空格、中文、`?`、`#`、`%`、`&`、`.` 等其它字符。
- 不允许出现空分段（如 `/a//b/`）。

### 分类 URL 别名 `case-categories.slug`

- 只允许：**小写字母 `a-z`、数字 `0-9`、`-`、`_`**。
- 保留原有保留字限制：`page`、`blog` 不可用。

### 文章 URL 别名 `cases.slug`

- 与分类一致：小写字母、数字、`-`、`_`；保留字规则不变。

## 实现位置

- 新增共享校验 `cms/src/lib/pageRoute.ts`：`validatePageRoute(value): true | string`。
- `cms/src/collections/Pages.ts`：`route.validate` 改用 `validatePageRoute`。
- `cms/src/components/PagesListView.tsx`：新建/编辑/复制页面前先本地校验，错误直接提示。
- `cms/src/collections/caseSlug.ts`：`SLUG_PATTERN` 增加下划线，错误文案同步。
- `cms/src/collections/CaseCategories.ts`、`cms/src/components/admin/CategoryListView.tsx`、`cms/src/components/admin/SlugField.tsx`：说明文案同步。
- 用户指南 `cms/docs/user-guide/03-pages.md`、`04-articles.md`：写明允许字符。

## 非目标

- 不自动把大写转小写、不自动替换非法字符；由用户修正。
- 不修改已有数据的路由或 slug。
- 不改变页面/分类/文章的 URL 生成结构。

## 测试

- `validatePageRoute`：根路径、单级、多级、数字与下划线通过；缺首尾 `/`、大写、空格、中文、特殊字符、空分段、空值失败。
- `validateCaseSlug`：新增下划线与数字组合通过；旧规则用例仍通过；保留字与空值行为不变。
- 全量测试与 `tsc --noEmit`。
