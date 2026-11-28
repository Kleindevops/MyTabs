import { ref } from 'vue'

export type DialogVariant = 'default' | 'danger' | 'warning' | 'info'

export interface ConfirmOptions {
  title?: string
  message: string
  confirmText?: string
  cancelText?: string
  variant?: DialogVariant
}

export interface PromptOptions {
  title: string
  message?: string
  placeholder?: string
  defaultValue?: string
  confirmText?: string
  cancelText?: string
}

export interface ActiveDialogState {
  mode: 'confirm' | 'prompt'
  title: string
  message: string
  confirmText: string
  cancelText: string
  variant: DialogVariant
  placeholder?: string
  inputValue: string
  resolve: (value: any) => void
}

export const dialogState = ref<ActiveDialogState | null>(null)

export function showConfirm(options: string | ConfirmOptions): Promise<boolean> {
  const opts: ConfirmOptions = typeof options === 'string' ? { message: options } : options
  if (dialogState.value) {
    dialogState.value.resolve(dialogState.value.mode === 'prompt' ? null : false)
  }
  return new Promise<boolean>((resolve) => {
    dialogState.value = {
      mode: 'confirm',
      title: opts.title || '确认操作',
      message: opts.message,
      confirmText: opts.confirmText || '确定',
      cancelText: opts.cancelText || '取消',
      variant: opts.variant || 'default',
      inputValue: '',
      resolve
    }
  })
}

export function showPrompt(options: PromptOptions): Promise<string | null> {
  if (dialogState.value) {
    dialogState.value.resolve(dialogState.value.mode === 'prompt' ? null : false)
  }
  return new Promise<string | null>((resolve) => {
    dialogState.value = {
      mode: 'prompt',
      title: options.title,
      message: options.message || '',
      confirmText: options.confirmText || '确定',
      cancelText: options.cancelText || '取消',
      variant: 'default',
      placeholder: options.placeholder || '',
      inputValue: options.defaultValue || '',
      resolve
    }
  })
}

export function closeDialog(confirmed: boolean) {
  const current = dialogState.value
  if (!current) return
  dialogState.value = null
  if (current.mode === 'prompt') {
    current.resolve(confirmed ? current.inputValue : null)
  } else {
    current.resolve(confirmed)
  }
}
