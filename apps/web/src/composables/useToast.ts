import { readonly, ref } from 'vue'

export type ToastType = 'info' | 'success' | 'error'

export interface ToastItem {
  id: number
  message: string
  type: ToastType
}

export interface ShowToastOptions {
  type?: ToastType
  duration?: number
}

const ERROR_PATTERN = /失败|错误|无效|不能为空|不能少于|不足|未找到|禁止|不支持|未允许|异常|超时|无法|请输入|请选择/
const SUCCESS_PATTERN = /已保存|已创建|已删除|已更新|已发送|已同步|已导出|已撤销|已允许|已下线|已执行|已生成|已取消|已清空|已完成|完成|成功|通过/

const toasts = ref<ToastItem[]>([])
const timers = new Map<number, ReturnType<typeof setTimeout>>()
let nextId = 1

function inferToastType(message: string): ToastType {
  if (ERROR_PATTERN.test(message)) return 'error'
  if (SUCCESS_PATTERN.test(message)) return 'success'
  return 'info'
}

export function dismissToast(id: number) {
  const timer = timers.get(id)
  if (timer) {
    clearTimeout(timer)
    timers.delete(id)
  }
  toasts.value = toasts.value.filter((item) => item.id !== id)
}

export function showToast(message: string, options: ShowToastOptions = {}) {
  const trimmed = message.trim()
  if (!trimmed) return

  const type = options.type ?? inferToastType(trimmed)
  const duration = options.duration ?? (type === 'error' ? 4500 : 3200)

  const existing = toasts.value.find((item) => item.message === trimmed && item.type === type)
  if (existing) {
    const oldTimer = timers.get(existing.id)
    if (oldTimer) clearTimeout(oldTimer)
    timers.set(
      existing.id,
      setTimeout(() => dismissToast(existing.id), duration),
    )
    return existing.id
  }

  const id = nextId++
  const nextList = [...toasts.value, { id, message: trimmed, type }]
  if (nextList.length > 3) {
    const removed = nextList.shift()
    if (removed) {
      const oldTimer = timers.get(removed.id)
      if (oldTimer) {
        clearTimeout(oldTimer)
        timers.delete(removed.id)
      }
    }
  }
  toasts.value = nextList

  timers.set(
    id,
    setTimeout(() => dismissToast(id), duration),
  )

  return id
}

export function useToast() {
  return {
    toasts: readonly(toasts),
    showToast,
    dismissToast,
  }
}
