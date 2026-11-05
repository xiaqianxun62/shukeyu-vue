/* 全局轻反馈：toast 通知 + 模态确认框，替代生硬的原生 alert/confirm。
   模块级单例，页面挂一个 <FeedbackHost /> 即可，任意位置调用 useFeedback()。 */
import { reactive, readonly } from 'vue'

export type ToastType = 'success' | 'error' | 'info'

interface ToastItem {
  id: number
  type: ToastType
  message: string
}

export interface ConfirmOptions {
  title: string
  /** 主说明（支持纯文本） */
  message?: string
  /** 多行明细，等宽卡片展示（如抽签结果、撤销后果） */
  detail?: string[]
  confirmText?: string
  cancelText?: string
  /** 危险操作：确认键用红色 */
  danger?: boolean
  /** 只提示不需选择时隐藏取消键（alert 语义） */
  hideCancel?: boolean
}

interface DialogState extends Omit<ConfirmOptions, 'detail' | 'message'> {
  visible: boolean
  message: string
  detail: string[]
  resolve: ((ok: boolean) => void) | null
}

const DEFAULT_DURATION = 3200

let toastSeq = 0

const state = reactive({
  toasts: [] as ToastItem[],
  dialog: {
    visible: false,
    title: '',
    message: '',
    detail: [] as string[],
    confirmText: '确定',
    cancelText: '取消',
    danger: false,
    hideCancel: false,
    resolve: null as ((ok: boolean) => void) | null,
  } as DialogState,
})

function dismiss(id: number): void {
  const i = state.toasts.findIndex((t) => t.id === id)
  if (i >= 0) state.toasts.splice(i, 1)
}

function push(type: ToastType, message: string, duration = DEFAULT_DURATION): void {
  const id = ++toastSeq
  state.toasts.push({ id, type, message })
  if (duration > 0) {
    window.setTimeout(() => dismiss(id), duration)
  }
}

function openDialog(options: ConfirmOptions): Promise<boolean> {
  // 极端情况下已有弹窗：直接按取消收尾，避免 resolve 泄漏
  if (state.dialog.visible && state.dialog.resolve) state.dialog.resolve(false)
  Object.assign(state.dialog, {
    visible: true,
    title: options.title,
    message: options.message ?? '',
    detail: options.detail ?? [],
    confirmText: options.confirmText ?? '确定',
    cancelText: options.cancelText ?? '取消',
    danger: !!options.danger,
    hideCancel: !!options.hideCancel,
  })
  return new Promise<boolean>((resolve) => {
    state.dialog.resolve = resolve
  })
}

function settleDialog(ok: boolean): void {
  state.dialog.visible = false
  const r = state.dialog.resolve
  state.dialog.resolve = null
  r?.(ok)
}

export function useFeedback() {
  return {
    state: readonly(state),
    toast: {
      success: (msg: string) => push('success', msg),
      error: (msg: string) => push('error', msg, 4200),
      info: (msg: string) => push('info', msg),
    },
    confirm: (options: ConfirmOptions) => openDialog(options),
    alert: (title: string, message?: string, detail?: string[]) =>
      openDialog({ title, message, detail, confirmText: '我知道了', hideCancel: true }),
    settleDialog,
    dismissToast: dismiss,
  }
}
