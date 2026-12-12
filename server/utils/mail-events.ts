import { EventEmitter } from 'node:events'

export type MailSyncEvent = {
  type: 'synced'
  accountId: string
  newCount: number
  at: string
}

const globalForMailEvents = globalThis as unknown as {
  koiMailEvents?: EventEmitter
}

const emitter = globalForMailEvents.koiMailEvents ?? new EventEmitter()
emitter.setMaxListeners(200)
globalForMailEvents.koiMailEvents = emitter

export function emitMailEvent(event: Omit<MailSyncEvent, 'at'>) {
  emitter.emit('mail', {
    ...event,
    at: new Date().toISOString(),
  } satisfies MailSyncEvent)
}

export function subscribeMailEvents(listener: (event: MailSyncEvent) => void) {
  emitter.on('mail', listener)
  return () => {
    emitter.off('mail', listener)
  }
}
