import { onMounted, onUnmounted } from 'vue'
import { $fetch } from '../nuxt-compat'

export type MailTaskItem = {
  id: string
  title: string
  status: 'pending' | 'done'
  dueAt?: string | null
  priority: 'high' | 'normal' | 'low'
  sourceEmailId?: string | null
  senderEmail?: string | null
  notes?: string | null
  createdAt: string
}

// A local hint only. Extensions fetch their own authenticated changes.
export function notifyTaskChange() {
  window.dispatchEvent(new Event('orbit:changes'))
}

type TaskFields = Partial<Pick<MailTaskItem, 'title' | 'dueAt' | 'priority' | 'notes' | 'status'>>

export async function createMailTask(body: TaskFields & { title: string }) {
  const { task } = await $fetch<{ task: MailTaskItem }>('/api/tasks', { method: 'POST', body })
  notifyTaskChange()
  return task
}

export async function updateMailTask(id: string, body: TaskFields) {
  const { task } = await $fetch<{ task: MailTaskItem }>(`/api/tasks/${encodeURIComponent(id)}`, { method: 'PATCH', body })
  notifyTaskChange()
  return task
}

export async function deleteMailTask(id: string) {
  await $fetch(`/api/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' })
  notifyTaskChange()
}

// Re-read through the current mail session. Never trust task data from page events.
export function useTaskRefresh(apply: (tasks: MailTaskItem[]) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let revision = 0
  function cancel() {
    revision++
    clearTimeout(timer)
  }
  function schedule() {
    cancel()
    const current = revision
    timer = setTimeout(async () => {
      try {
        const { tasks } = await $fetch<{ tasks: MailTaskItem[] }>('/api/tasks-events')
        if (current === revision) apply(tasks)
      } catch { /* Keep the last list while offline. */ }
    }, 150)
  }
  onMounted(() => {
    window.addEventListener('orbit:tasks-updated', schedule)
    window.addEventListener('orbit:changes', cancel)
    window.addEventListener('focus', schedule)
  })
  onUnmounted(() => {
    cancel()
    window.removeEventListener('orbit:tasks-updated', schedule)
    window.removeEventListener('orbit:changes', cancel)
    window.removeEventListener('focus', schedule)
  })
}
