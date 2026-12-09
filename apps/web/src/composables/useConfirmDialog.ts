import { ref } from 'vue'

export type ConfirmDialogOptions = {
  title: string
  description?: string
  confirmText?: string
  cancelText?: string
  variant?: 'default' | 'destructive'
}

type ActiveConfirmState = ConfirmDialogOptions & {
  open: boolean
  resolve: ((confirmed: boolean) => void) | null
}

const state = ref<ActiveConfirmState>({
  open: false,
  title: '',
  description: '',
  confirmText: '确定',
  cancelText: '取消',
  variant: 'default',
  resolve: null,
})

export function confirmDialog(options: ConfirmDialogOptions): Promise<boolean> {
  if (state.value.resolve) {
    state.value.resolve(false)
  }

  return new Promise<boolean>((resolve) => {
    state.value = {
      open: true,
      title: options.title,
      description: options.description ?? '',
      confirmText: options.confirmText ?? '确定',
      cancelText: options.cancelText ?? '取消',
      variant: options.variant ?? 'default',
      resolve,
    }
  })
}

export function useConfirmDialogState() {
  function respond(confirmed: boolean) {
    const resolver = state.value.resolve
    state.value = {
      ...state.value,
      open: false,
      resolve: null,
    }
    resolver?.(confirmed)
  }

  return {
    state,
    respond,
  }
}
