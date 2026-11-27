import { describe, it, expect } from 'vitest'
import { normalizePageRoute, resolvePageRouteInput, validatePageRoute } from '../pageRoute'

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

  it('rejects blank list-view input instead of treating it as root', () => {
    expect(resolvePageRouteInput('')).toEqual({ error: '路由必填' })
    expect(resolvePageRouteInput('   ')).toEqual({ error: '路由必填' })
  })

  it('normalizes and validates list-view input', () => {
    expect(resolvePageRouteInput('about')).toEqual({ route: '/about/' })
    expect(resolvePageRouteInput('//about//')).toEqual({ route: '/about/' })
    expect(resolvePageRouteInput('/About/')).toEqual({ error: ILLEGAL })
  })
})
