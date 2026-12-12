import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { createRouter } from '../apps/api/src/routes'
import { createApp } from '../apps/api/src/app'

const expected = readFileSync(new URL('./fixtures/api-routes.txt', import.meta.url), 'utf8').trim().split('\n')

it('preserves all API methods, paths and their registration order', () => {
  const routes = createRouter().stack.flatMap(layer =>
    layer.methods.filter(method => method !== 'HEAD').map(method => method + ' ' + layer.path),
  )
  expect(routes).toEqual(expected)
})

it('creates independent apps without starting a server or registering signal listeners', () => {
  const before = process.listenerCount('SIGTERM')
  const a = createApp()
  const b = createApp()
  expect(a).not.toBe(b)
  expect(a.middleware.length).toEqual(b.middleware.length)
  expect(process.listenerCount('SIGTERM')).toBe(before)
})
