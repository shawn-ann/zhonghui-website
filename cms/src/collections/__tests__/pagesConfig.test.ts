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
