export const PAGE_ROUTE_SEGMENT = /^[a-z0-9_-]+$/

export function normalizePageRoute(value: string): string {
  const v = value.trim()
  if (!v) return '/'
  const clean = v.replace(/^\/+/, '').replace(/\/+$/, '')
  return clean ? `/${clean}/` : '/'
}

export function resolvePageRouteInput(value: unknown): { route: string } | { error: string } {
  const input = typeof value === 'string' ? value.trim() : ''
  if (!input) return { error: '路由必填' }
  const route = normalizePageRoute(input)
  const error = validatePageRoute(route)
  return error === true ? { route } : { error }
}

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
