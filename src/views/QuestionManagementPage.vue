<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useAuth } from '../composables/useAuth'
import { useFeedback } from '../composables/useFeedback'
import * as questionsApi from '../api/verification'
import type { QuestionCreateRequest, VerificationQuestion } from '../api/verification'
import LoadingSpinner from '../components/ui/LoadingSpinner.vue'
import FeedbackHost from '../components/ui/FeedbackHost.vue'

const emit = defineEmits<{ back: [] }>()

const { toast, confirm } = useFeedback()

const { isLoggedIn, has } = useAuth()
const loading = ref(true)
const list = ref<VerificationQuestion[]>([])
const error = ref('')

/** 模态框状态：null = 新增；有值 = 编辑中的 ID */
const editingId = ref<number | null>(null)
const showModal = ref(false)
const form = ref<QuestionCreateRequest>({ question: '', answer: '', enabled: 1 })
const submitting = ref(false)
const formError = ref('')
const deletingId = ref<number | null>(null)

const canAccess = computed(() => isLoggedIn.value && has('verify:manage'))
const editingItem = computed(() => list.value.find((q) => q.id === editingId.value))

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    list.value = await questionsApi.listQuestions()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '加载失败'
  } finally {
    loading.value = false
  }
}

function openCreate(): void {
  editingId.value = null
  form.value = { question: '', answer: '', enabled: 1 }
  formError.value = ''
  showModal.value = true
}

function openEdit(q: VerificationQuestion): void {
  editingId.value = q.id
  form.value = { question: q.question, answer: q.answer, enabled: q.enabled }
  formError.value = ''
  showModal.value = true
}

function closeModal(): void {
  showModal.value = false
}

async function handleSubmit(): Promise<void> {
  if (!form.value.question.trim() || !form.value.answer.trim()) {
    formError.value = '问题和答案都不能为空'
    return
  }
  submitting.value = true
  formError.value = ''
  try {
    if (editingId.value) {
      await questionsApi.updateQuestion(editingId.value, form.value)
    } else {
      await questionsApi.createQuestion(form.value)
    }
    closeModal()
    toast.success(editingId.value ? '问题已更新' : '问题已新增')
    await load()
  } catch (e) {
    formError.value = e instanceof Error ? e.message : '保存失败'
  } finally {
    submitting.value = false
  }
}

async function handleDelete(q: VerificationQuestion): Promise<void> {
  if (deletingId.value !== null) return
  const short = q.question.slice(0, 30) + (q.question.length > 30 ? '…' : '')
  const ok = await confirm({
    title: '删除问题',
    message: `确定要删除问题「${short}」吗？`,
    detail: ['此操作不可恢复'],
    confirmText: '删除',
    danger: true,
  })
  if (!ok) return
  deletingId.value = q.id
  try {
    await questionsApi.deleteQuestion(q.id)
    list.value = list.value.filter((item) => item.id !== q.id)
    toast.success('问题已删除')
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '删除失败')
  } finally {
    deletingId.value = null
  }
}

onMounted(load)
</script>

<template>
  <div class="admin-page">
    <header class="top">
      <button class="back" @click="emit('back')">← 返回官网</button>
      <h1>身份校验 · 问题管理</h1>
      <span v-if="canAccess" class="hint">共 {{ list.length }} 道题</span>
      <button v-if="canAccess" class="btn primary" @click="openCreate">+ 新增问题</button>
    </header>

    <section v-if="!canAccess" class="denied">
      <h2>需要管理员权限</h2>
      <p>请用管理员账号登录后再访问此页面。</p>
      <button class="btn primary" @click="emit('back')">返回</button>
    </section>

    <section v-else class="content">
      <!-- 骨架屏 -->
      <table v-if="loading" class="admin-skeleton" aria-label="问题列表加载中">
        <tbody>
          <tr v-for="n in 5" :key="n" class="sk-row">
            <td>
              <div class="admin-sk-line admin-sk-w34"></div>
              <div class="admin-sk-line admin-sk-w16 admin-sk-mt6"></div>
            </td>
          </tr>
        </tbody>
      </table>

      <div v-else-if="error" class="admin-state">
        <span class="admin-state-ic err">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.4v.1" />
          </svg>
        </span>
        <p class="admin-state-text">{{ error }}</p>
        <button class="btn primary" @click="load">重新加载</button>
      </div>

      <div v-else-if="list.length === 0" class="admin-state">
        <span class="admin-state-ic">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M9.5 8.5h.01M9 13a6 6 0 0 1 6.5-4.4" />
            <path d="M12 22c5.5 0 10-4.5 10-10S17.5 2 12 2 2 6.5 2 12c0 1.6.4 3.1 1 4.4L2 22l5.6-1c1.3.6 2.8 1 4.4 1Z" />
          </svg>
        </span>
        <p class="admin-state-text">还没有任何问题，点击右上角「+ 新增问题」开始配置吧</p>
      </div>

      <table v-else class="questions-table">
        <thead>
          <tr>
            <th class="col-id">#</th>
            <th>问题</th>
            <th>正确答案（多个用 | 分隔）</th>
            <th>状态</th>
            <th class="col-actions"></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="q in list" :key="q.id" :class="{ disabled: q.enabled === 0 }">
            <td class="col-id" data-label="#">{{ q.id }}</td>
            <td class="question-cell" data-label="问题">{{ q.question }}</td>
            <td class="answer-cell" data-label="正确答案">
              <code>{{ q.answer }}</code>
            </td>
            <td data-label="状态">
              <span :class="['tag', q.enabled === 1 ? 'on' : 'off']">
                {{ q.enabled === 1 ? '启用中' : '已停用' }}
              </span>
            </td>
            <td class="col-actions">
              <button class="btn" :disabled="deletingId === q.id" @click="openEdit(q)">编辑</button>
              <button class="btn danger" :disabled="deletingId === q.id" @click="handleDelete(q)">
                <LoadingSpinner v-if="deletingId === q.id" :size="12" light label="" />
                删除
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </section>

    <!-- 新增 / 编辑 模态框 -->
    <Transition name="modal-mask">
      <div v-if="showModal" class="modal-mask" @click.self="closeModal">
        <Transition name="modal-pop" appear>
          <div v-if="showModal" class="modal">
            <h2>{{ editingItem ? '编辑问题' : '新增问题' }}</h2>
            <label class="field">
              <span>问题文本</span>
              <textarea
                v-model="form.question"
                rows="2"
                maxlength="500"
                placeholder="例如：羽毛球场地的长和宽分别是多少米？"
              />
            </label>
            <label class="field">
              <span>正确答案</span>
              <input
                v-model="form.answer"
                type="text"
                maxlength="500"
                placeholder="多个答案用 | 分隔，如：答案A|答案B"
              />
              <small>比对时会 trim + 忽略大小写</small>
            </label>
            <label class="field inline">
              <span>启用状态</span>
              <select v-model="form.enabled">
                <option :value="1">启用（前台可抽到此题）</option>
                <option :value="0">停用（前台不会抽到此题）</option>
              </select>
            </label>

            <div v-if="formError" class="form-error">{{ formError }}</div>

            <div class="modal-actions">
              <button class="btn" @click="closeModal">取消</button>
              <button class="btn primary" :disabled="submitting" @click="handleSubmit">
                <LoadingSpinner v-if="submitting" :size="13" light label="" />
                {{ submitting ? '保存中…' : '保存' }}
              </button>
            </div>
          </div>
        </Transition>
      </div>
    </Transition>

    <FeedbackHost />
  </div>
</template>

<style scoped>
.admin-page {
  min-height: 100vh;
  background: #faf7f0;
  padding: 24px 28px 48px;
  max-width: 1100px;
  margin: 0 auto;
}
.top {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 24px;
}
.top h1 { font-size: 20px; font-weight: 700; color: #1a2e2a; margin: 0; }
.back { background: none; border: none; color: #14665b; font-size: 14px; cursor: pointer; transition: transform .15s ease; }
.back:hover { color: #0e4a43; }
.back:active { transform: translateX(-2px); }
.hint { margin-left: auto; color: #5a726d; font-size: 13px; }
.denied { text-align: center; padding: 60px 20px; color: #1a2e2a; }
.denied h2 { margin: 0 0 12px; }
.denied p { color: #5a726d; margin-bottom: 24px; }

.btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  border: none; border-radius: 8px; padding: 8px 16px; cursor: pointer;
  font-size: 13px; font-weight: 600;
  background: #e3e8e6; color: #1a2e2a;
  transition: background .2s ease, box-shadow .2s ease, transform .1s ease;
}
.btn:hover:not(:disabled) { background: #d3dad7; }
.btn.primary { background: #14665b; color: #fff; }
.btn.primary:hover:not(:disabled) { background: #0e5249; box-shadow: 0 3px 10px rgba(20,102,91,.22); }
.btn.danger { background: #b33a2e; color: #fff; }
.btn.danger:hover:not(:disabled) { background: #9a3127; box-shadow: 0 3px 10px rgba(179,58,46,.22); }
.btn:active:not(:disabled) { transform: scale(.97); }
.btn:disabled { opacity: .6; cursor: not-allowed; }

.questions-table {
  width: 100%; border-collapse: separate; border-spacing: 0;
  background: #fff; border-radius: 12px; overflow: hidden;
  box-shadow: 0 2px 8px rgba(20,102,91,.08);
}
.questions-table th, .questions-table td {
  text-align: left; padding: 12px 14px;
  border-bottom: 1px solid #f0efea; font-size: 13px;
}
.questions-table thead th {
  background: #f1f5f3; color: #5a726d; font-weight: 600; font-size: 12px;
}
.questions-table tbody tr { transition: background .15s ease; }
.questions-table tbody tr:hover { background: #f7faf9; }
.questions-table tbody tr:last-child td { border-bottom: none; }
.questions-table tr.disabled { opacity: 0.55; }

.col-id { width: 40px; color: #5a726d; text-align: center; }
.col-actions { width: 160px; text-align: right; }
.col-actions .btn { margin-left: 6px; }

.question-cell { max-width: 360px; }
.answer-cell code {
  background: #f1f5f3; padding: 2px 6px; border-radius: 4px;
  font-size: 12px; color: #14665b; word-break: break-all;
}

.tag {
  font-size: 11px; padding: 2px 8px; border-radius: 4px; font-weight: 600;
}
.tag.on { background: #e8f4e0; color: #27ae60; }
.tag.off { background: #f0efea; color: #999; }

/* 模态框 */
.modal-mask {
  position: fixed; inset: 0; background: rgba(26,46,42,.45);
  backdrop-filter: blur(2px); -webkit-backdrop-filter: blur(2px);
  display: flex; align-items: center; justify-content: center; z-index: 100;
}
.modal-mask-enter-active, .modal-mask-leave-active { transition: opacity .22s ease; }
.modal-mask-enter-from, .modal-mask-leave-to { opacity: 0; }
.modal-pop-enter-active { transition: transform .28s cubic-bezier(.2,.8,.2,1), opacity .22s ease; }
.modal-pop-leave-active { transition: transform .18s ease-in, opacity .18s ease-in; }
.modal-pop-enter-from { opacity: 0; transform: translateY(16px) scale(.97); }
.modal-pop-leave-to { opacity: 0; transform: translateY(6px) scale(.985); }
.modal {
  background: #fff; border-radius: 12px; padding: 24px;
  width: 480px; max-width: 90vw; box-shadow: 0 20px 48px rgba(0,0,0,.2);
}
.modal h2 { margin: 0 0 20px; font-size: 18px; color: #1a2e2a; }
.field { display: flex; flex-direction: column; gap: 6px; margin-bottom: 14px; font-size: 13px; color: #5a726d; }
.field span { font-weight: 600; color: #1a2e2a; }
.field textarea, .field input, .field select {
  border: 1px solid #d0d0c8; border-radius: 6px; padding: 8px 10px;
  font-size: 13px; color: #1a2e2a; font-family: inherit;
  transition: border-color .15s ease, box-shadow .15s ease;
}
.field textarea:focus, .field input:focus, .field select:focus {
  outline: none; border-color: #14665b; box-shadow: 0 0 0 3px rgba(20,102,91,.12);
}
.field textarea { resize: vertical; }
.field small { color: #999; font-size: 11px; }
.form-error { background: #fdecea; color: #b33a2e; padding: 8px 12px; border-radius: 6px; font-size: 12px; margin-bottom: 12px; }
.modal-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }

/* ===== 手机适配（≤640px） ===== */
@media (max-width: 640px) {
  .admin-page { padding: 16px 14px 40px; }
  .top { flex-wrap: wrap; gap: 10px; margin-bottom: 16px; }
  .top h1 { font-size: 18px; order: 2; flex-basis: 100%; }
  .back { order: 1; }
  .hint { order: 3; margin-left: 0; font-size: 12px; }
  .top .btn.primary { order: 4; margin-left: auto; }

  .questions-table thead { display: none; }
  .questions-table, .questions-table tbody, .questions-table tr, .questions-table td {
    display: block; width: 100%;
  }
  .questions-table { background: transparent; box-shadow: none; border-radius: 0; }
  .questions-table tbody { display: flex; flex-direction: column; gap: 10px; }
  .questions-table tr {
    background: #fff; border-radius: 12px; padding: 4px 0;
    box-shadow: 0 2px 8px rgba(20,102,91,.08);
  }
  .questions-table td {
    display: flex; align-items: flex-start; justify-content: space-between;
    gap: 12px; padding: 8px 14px; border-bottom: 1px solid #f4f1ea;
    font-size: 13px;
  }
  .questions-table td:last-child { border-bottom: none; }
  .questions-table td::before {
    content: attr(data-label);
    color: #5a726d; font-size: 12px; font-weight: 600; flex-shrink: 0;
  }
  .questions-table td.col-actions {
    flex-direction: row; justify-content: flex-end; padding-top: 10px;
  }
  .questions-table td.col-actions::before { display: none; }
  .questions-table td.col-actions .btn { flex: 1; }
  .questions-table td.question-cell,
  .questions-table td.answer-cell { flex-direction: column; align-items: stretch; }
  .questions-table td.question-cell::before,
  .questions-table td.answer-cell::before { display: none; }
  .questions-table td.question-cell { font-weight: 600; color: #1a2e2a; }
  .questions-table td.answer-cell code { word-break: break-all; }

  .modal { width: 92vw; padding: 18px 16px; }
  .modal-actions { flex-direction: column-reverse; }
  .modal-actions .btn { width: 100%; }
}
</style>
