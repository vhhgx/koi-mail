import { afterEach, expect, it, vi } from 'vitest'
import { createMailTask, deleteMailTask, updateMailTask } from '../apps/web/src/lib/mail-tasks'

afterEach(() => vi.unstubAllGlobals())

it('signals only committed task writes, without sending task data or requiring an extension', async () => {
  const page = Object.assign(new EventTarget(), { location: { origin: 'http://localhost' } })
  vi.stubGlobal('window', page)
  const hints: Event[] = []
  const task = { id: 'abc', title: 'private' }
  const fetch = vi.fn(async () => Response.json({ task }))
  vi.stubGlobal('fetch', fetch)

  expect(await createMailTask({ title: task.title })).toEqual(task)
  page.addEventListener('orbit:changes', event => hints.push(event))
  await createMailTask({ title: task.title })
  await updateMailTask(task.id, { title: 'updated' })
  await updateMailTask(task.id, { status: 'done' })
  await updateMailTask(task.id, { status: 'pending' })
  await deleteMailTask(task.id)
  expect(hints).toHaveLength(5)
  for (const hint of hints) expect(hint).not.toHaveProperty('detail')

  fetch.mockResolvedValueOnce(Response.json({ message: 'unavailable' }, { status: 503 }))
  await expect(deleteMailTask(task.id)).rejects.toThrow()
  expect(hints).toHaveLength(5)
})
