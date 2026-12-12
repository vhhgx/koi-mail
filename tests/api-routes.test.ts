import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const expected = readFileSync(new URL('./fixtures/api-routes.txt', import.meta.url), 'utf8').trim().split('\n')

it('preserves all API methods, paths and their registration order', () => {
  const source = readFileSync(new URL('../apps/api/src/index.ts', import.meta.url), 'utf8')
  const routes = [...source.matchAll(/^router\.(\w+)\('([^']+)'/gm)]
    .map(([, method, path]) => method.toUpperCase() + ' ' + path)
  expect(routes).toEqual(expected)
})
