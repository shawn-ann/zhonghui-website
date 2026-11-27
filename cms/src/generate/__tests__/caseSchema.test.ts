import { describe, expect, it } from 'vitest'
import { RESERVED_SLUGS, validateCaseSlug } from '../../collections/caseSlug'

describe('case slug validation', () => {
  it('accepts lowercase kebab-case and underscores', () => {
    expect(validateCaseSlug('study-case')).toBe(true)
    expect(validateCaseSlug('xiaocao-2025')).toBe(true)
    expect(validateCaseSlug('study_case')).toBe(true)
    expect(validateCaseSlug('study_case_2026')).toBe(true)
  })

  it('rejects uppercase and invalid characters', () => {
    const message = 'slug 只能使用小写字母、数字、连字符和下划线'
    expect(validateCaseSlug('Page')).toBe(message)
    expect(validateCaseSlug('中文')).toBe(message)
    expect(validateCaseSlug('a b')).toBe(message)
  })

  it('rejects reserved words and empty values', () => {
    expect(validateCaseSlug('page')).toBe('slug 不能使用保留字 page/blog')
    expect(validateCaseSlug('blog')).toBe('slug 不能使用保留字 page/blog')
    expect(validateCaseSlug('')).toBe('slug 必填')
    expect(validateCaseSlug(undefined)).toBe('slug 必填')
  })

  it('allows an empty optional value only when explicitly permitted', () => {
    expect(validateCaseSlug('', { optional: true })).toBe(true)
    expect(RESERVED_SLUGS.has('blog')).toBe(true)
  })
})
