<!-- 全局反馈宿主：toast 通知栈 + 确认/提示弹窗。每个使用 useFeedback 的页面挂一个 -->
<script setup lang="ts">
import { useFeedback } from '../../composables/useFeedback'

const { state, settleDialog, dismissToast } = useFeedback()
</script>

<template>
  <!-- Toast 通知栈 -->
  <Teleport to="body">
    <div class="fb-toast-stack" aria-live="polite">
      <TransitionGroup name="fb-toast" tag="div" class="fb-toast-list">
        <div v-for="t in state.toasts" :key="t.id" class="fb-toast" :class="t.type">
          <span class="fb-toast-icon">
            <!-- 成功 -->
            <svg v-if="t.type === 'success'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="9" />
              <path d="m8.5 12.2 2.4 2.4 4.8-5" />
            </svg>
            <!-- 失败 -->
            <svg v-else-if="t.type === 'error'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7.5v5.5M12 16.4v.1" />
            </svg>
            <!-- 普通提示 -->
            <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 11v5M12 7.6v.1" />
            </svg>
          </span>
          <span class="fb-toast-msg">{{ t.message }}</span>
          <button class="fb-toast-close" aria-label="关闭" @click="dismissToast(t.id)">×</button>
        </div>
      </TransitionGroup>
    </div>

    <!-- 确认 / 提示弹窗 -->
    <Transition name="fb-mask">
      <div v-if="state.dialog.visible" class="fb-mask" @click.self="settleDialog(false)">
        <Transition name="fb-dialog" appear>
          <div v-if="state.dialog.visible" class="fb-dialog" role="dialog" aria-modal="true">
            <div class="fb-dialog-head">
              <span class="fb-dialog-icon" :class="{ danger: state.dialog.danger, info: state.dialog.hideCancel }">
                <!-- 危险：感叹三角 -->
                <svg v-if="state.dialog.danger" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
                  <path d="M12 9v4M12 16.5v.1" />
                </svg>
                <!-- 提示：信息圆 -->
                <svg v-else-if="state.dialog.hideCancel" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 11v5M12 7.6v.1" />
                </svg>
                <!-- 普通确认：问号圆 -->
                <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M9.4 9.3a2.7 2.7 0 1 1 3.7 2.6c-.8.3-1.1.8-1.1 1.6M12 16.8v.1" />
                </svg>
              </span>
              <h3>{{ state.dialog.title }}</h3>
            </div>
            <div class="fb-dialog-body">
              <p v-if="state.dialog.message" class="fb-dialog-msg">{{ state.dialog.message }}</p>
              <div v-if="state.dialog.detail.length" class="fb-dialog-detail">
                <p v-for="(line, i) in state.dialog.detail" :key="i">{{ line }}</p>
              </div>
            </div>
            <div class="fb-dialog-foot">
              <button v-if="!state.dialog.hideCancel" class="fb-btn" @click="settleDialog(false)">
                {{ state.dialog.cancelText }}
              </button>
              <button class="fb-btn primary" :class="{ danger: state.dialog.danger }" @click="settleDialog(true)">
                {{ state.dialog.confirmText }}
              </button>
            </div>
          </div>
        </Transition>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
/* ===== Toast ===== */
.fb-toast-stack { position: fixed; top: 20px; right: 20px; z-index: 3000; pointer-events: none; }
.fb-toast-list { display: flex; flex-direction: column; gap: 10px; }
.fb-toast {
  pointer-events: auto;
  display: flex; align-items: center; gap: 10px;
  min-width: 260px; max-width: min(380px, calc(100vw - 40px));
  background: #fff; border-radius: 12px; padding: 12px 14px;
  box-shadow: 0 8px 28px rgba(20, 62, 55, 0.16);
  border: 1px solid #eceae4;
}
.fb-toast-icon { width: 20px; height: 20px; flex-shrink: 0; display: inline-flex; }
.fb-toast.success .fb-toast-icon { color: #2e8b57; }
.fb-toast.error .fb-toast-icon { color: #b33a2e; }
.fb-toast.info .fb-toast-icon { color: #14665b; }
.fb-toast.success { border-left: 3px solid #2e8b57; }
.fb-toast.error { border-left: 3px solid #b33a2e; }
.fb-toast.info { border-left: 3px solid #14665b; }
.fb-toast-msg { font-size: 13px; color: #1a2e2a; line-height: 1.5; flex: 1; }
.fb-toast-close {
  border: none; background: none; color: #9aa8a4; font-size: 18px; line-height: 1;
  cursor: pointer; padding: 2px 4px; border-radius: 6px; flex-shrink: 0;
}
.fb-toast-close:hover { color: #1a2e2a; background: #f4f4f2; }

.fb-toast-enter-active { transition: all 0.32s cubic-bezier(0.2, 0.8, 0.2, 1); }
.fb-toast-leave-active { transition: all 0.24s ease-in; position: relative; }
.fb-toast-enter-from { opacity: 0; transform: translateX(40px) scale(0.96); }
.fb-toast-leave-to { opacity: 0; transform: translateX(24px) scale(0.96); }
.fb-toast-move { transition: transform 0.28s ease; }

/* ===== Dialog ===== */
.fb-mask {
  position: fixed; inset: 0; z-index: 2000;
  background: rgba(11, 40, 35, 0.45);
  backdrop-filter: blur(2px); -webkit-backdrop-filter: blur(2px);
  display: flex; align-items: center; justify-content: center; padding: 16px;
}
.fb-dialog {
  width: 420px; max-width: 100%;
  background: #fff; border-radius: 16px; overflow: hidden;
  box-shadow: 0 20px 60px rgba(11, 40, 35, 0.28);
}
.fb-dialog-head { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 24px 24px 8px; }
.fb-dialog-icon {
  width: 48px; height: 48px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  background: rgba(20, 102, 91, 0.1); color: #14665b;
}
.fb-dialog-icon svg { width: 26px; height: 26px; }
.fb-dialog-icon.danger { background: rgba(179, 58, 46, 0.1); color: #b33a2e; }
.fb-dialog-icon.info { background: rgba(46, 139, 87, 0.12); color: #2e8b57; }
.fb-dialog-head h3 { margin: 0; font-size: 16px; font-weight: 700; color: #1a2e2a; text-align: center; }
.fb-dialog-body { padding: 8px 24px 20px; }
.fb-dialog-msg { margin: 0; font-size: 14px; color: #5a726d; line-height: 1.65; text-align: center; white-space: pre-wrap; }
.fb-dialog-detail {
  margin-top: 12px; background: #f7f9f8; border: 1px solid #eceae4; border-radius: 10px;
  padding: 10px 14px;
}
.fb-dialog-detail p { margin: 0; font-size: 13px; color: #1a2e2a; line-height: 1.9; }
.fb-dialog-foot { display: flex; gap: 10px; padding: 0 24px 22px; }
.fb-btn {
  flex: 1; padding: 10px 0; border-radius: 10px; border: 1px solid #dfe6e3;
  background: #fff; color: #1a2e2a; font-size: 14px; font-weight: 600; cursor: pointer;
  transition: background 0.18s, transform 0.1s;
}
.fb-btn:hover { background: #f4f8f6; }
.fb-btn:active { transform: scale(0.98); }
.fb-btn.primary { background: #14665b; border-color: #14665b; color: #fff; }
.fb-btn.primary:hover { background: #11574d; }
.fb-btn.primary.danger { background: #b33a2e; border-color: #b33a2e; }
.fb-btn.primary.danger:hover { background: #9e3228; }

.fb-mask-enter-active, .fb-mask-leave-active { transition: opacity 0.22s ease; }
.fb-mask-enter-from, .fb-mask-leave-to { opacity: 0; }
.fb-dialog-enter-active { transition: transform 0.26s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.22s ease; }
.fb-dialog-leave-active { transition: transform 0.16s ease-in, opacity 0.16s ease-in; }
.fb-dialog-enter-from { opacity: 0; transform: translateY(14px) scale(0.96); }
.fb-dialog-leave-to { opacity: 0; transform: translateY(6px) scale(0.98); }

@media (max-width: 480px) {
  .fb-toast-stack { top: 12px; right: 12px; left: 12px; }
  .fb-toast { min-width: 0; max-width: none; }
}
@media (prefers-reduced-motion: reduce) {
  .fb-toast-enter-active, .fb-toast-leave-active,
  .fb-mask-enter-active, .fb-mask-leave-active,
  .fb-dialog-enter-active, .fb-dialog-leave-active { transition-duration: 0.01ms; }
}
</style>
