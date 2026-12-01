<!-- 球场管理页面 -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useAuth } from '../composables/useAuth'
import { useFeedback } from '../composables/useFeedback'
import * as courtApi from '../api/court'
import LoadingSpinner from '../components/ui/LoadingSpinner.vue'
import FeedbackHost from '../components/ui/FeedbackHost.vue'

const emit = defineEmits<{ back: [] }>()
const { isLoggedIn, has } = useAuth()
const { toast, confirm } = useFeedback()

const loading = ref(true)
const list = ref<courtApi.CourtAdminItem[]>([])
const error = ref('')
const modalOpen = ref(false)
const editingId = ref<number | null>(null)
const saving = ref(false)
const togglingId = ref<number | null>(null)
const deletingId = ref<number | null>(null)

type Form = {
  name: string
  address: string
  lat: string
  lng: string
  sort: number
  enabled: number
  openTime: string
  closeTime: string
  slotMinutes: number
  bookingEnabled: number
  bookingDaysAhead: number
}
const EMPTY_FORM: Form = {
  name: '', address: '', lat: '', lng: '', sort: 0, enabled: 1,
  openTime: '08:00', closeTime: '22:00', slotMinutes: 60, bookingEnabled: 1, bookingDaysAhead: 7,
}
const form = ref<Form>({ ...EMPTY_FORM })

const canAccess = computed(() => isLoggedIn.value && has('court:manage'))

async function load(): Promise<void> {
  loading.value = true; error.value = ''
  try { list.value = await courtApi.listAllCourts() }
  catch (e) { error.value = e instanceof Error ? e.message : '加载失败' }
  finally { loading.value = false }
}

function openAdd(): void {
  editingId.value = null
  form.value = { ...EMPTY_FORM, sort: (list.value.length || 0) * 10 + 10 }
  modalOpen.value = true
}

function openEdit(c: courtApi.CourtAdminItem): void {
  editingId.value = c.id
  form.value = {
    name: c.name,
    address: c.address || '',
    lat: c.lat == null ? '' : String(c.lat),
    lng: c.lng == null ? '' : String(c.lng),
    sort: c.sort,
    enabled: c.enabled,
    openTime: c.openTime || '08:00',
    closeTime: c.closeTime || '22:00',
    slotMinutes: c.slotMinutes || 60,
    bookingEnabled: c.bookingEnabled == null ? 1 : c.bookingEnabled,
    bookingDaysAhead: c.bookingDaysAhead == null ? 7 : c.bookingDaysAhead,
  }
  modalOpen.value = true
}

function closeModal(): void { modalOpen.value = false }

async function handleSave(): Promise<void> {
  const name = form.value.name.trim()
  if (!name) { toast.error('球场名称不能为空'); return }
  saving.value = true
  try {
    const payload: courtApi.CourtForm = {
      name,
      address: form.value.address.trim() || undefined,
      lat: form.value.lat ? Number(form.value.lat) : null,
      lng: form.value.lng ? Number(form.value.lng) : null,
      sort: Number(form.value.sort) || 0,
      enabled: Number(form.value.enabled),
      openTime: form.value.openTime,
      closeTime: form.value.closeTime,
      slotMinutes: Number(form.value.slotMinutes) || 60,
      bookingEnabled: Number(form.value.bookingEnabled),
      bookingDaysAhead: Number(form.value.bookingDaysAhead) || 0,
    }
    if (editingId.value) await courtApi.updateCourt(editingId.value, payload)
    else await courtApi.createCourt(payload)
    modalOpen.value = false
    toast.success(editingId.value ? '球场信息已更新' : '球场已新增')
    await load()
  } catch (e) { toast.error(e instanceof Error ? e.message : '保存失败') }
  finally { saving.value = false }
}

async function handleToggle(c: courtApi.CourtAdminItem): Promise<void> {
  if (togglingId.value !== null || deletingId.value !== null) return
  togglingId.value = c.id
  try {
    await courtApi.toggleCourt(c.id)
    toast.success(c.enabled ? `已停用「${c.name}」` : `已启用「${c.name}」`)
    await load()
  } catch (e) { toast.error(e instanceof Error ? e.message : '操作失败') }
  finally { togglingId.value = null }
}

/** 被球局 / 赛事引用的球场不能删：删了历史记录会丢场地名与定位，只能停用 */
function refCount(c: courtApi.CourtAdminItem): number {
  return (c.gameCount || 0) + (c.tournamentCount || 0)
}

function refText(c: courtApi.CourtAdminItem): string {
  const parts: string[] = []
  if (c.gameCount) parts.push(`${c.gameCount} 个球局`)
  if (c.tournamentCount) parts.push(`${c.tournamentCount} 个赛事`)
  return parts.length ? parts.join(' / ') : '未被引用'
}

async function handleDelete(c: courtApi.CourtAdminItem): Promise<void> {
  if (togglingId.value !== null || deletingId.value !== null) return
  if (refCount(c) > 0) {
    toast.error(`「${c.name}」已被 ${refText(c)}使用，删除会让这些记录的场地名与定位失效，请改为「停用」`)
    return
  }
  const ok = await confirm({
    title: '删除球场',
    message: `确定要删除球场「${c.name}」吗？`,
    detail: ['该球场未被球局或赛事引用', '此操作不可恢复'],
    confirmText: '删除',
    danger: true,
  })
  if (!ok) return
  deletingId.value = c.id
  try {
    await courtApi.deleteCourt(c.id)
    toast.success(`球场「${c.name}」已删除`)
    await load()
  } catch (e) { toast.error(e instanceof Error ? e.message : '删除失败') }
  finally { deletingId.value = null }
}

onMounted(load)
</script>

<template>
  <div class="admin-page">
    <header class="top">
      <button class="back" @click="emit('back')">← 返回官网</button>
      <h1>球场场地管理</h1>
      <button class="btn primary add-btn" @click="openAdd">+ 新增球场</button>
    </header>

    <section v-if="!canAccess" class="denied">
      <h2>需要管理员权限</h2>
      <p>请用管理员账号登录后再访问此页面。</p>
      <button class="btn primary" @click="emit('back')">返回</button>
    </section>

    <section v-else class="content">
      <!-- 骨架屏 -->
      <table v-if="loading" class="admin-skeleton" aria-label="球场列表加载中">
        <tbody>
          <tr v-for="n in 5" :key="n" class="sk-row">
            <td>
              <div class="admin-sk-line admin-sk-w34"></div>
              <div class="admin-sk-line admin-sk-w60 admin-sk-mt6"></div>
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
            <path d="M3 21h18M5 21V8l7-5 7 5v13" />
            <path d="M9 21v-6h6v6" />
          </svg>
        </span>
        <p class="admin-state-text">还没有球场场地，点右上角「+ 新增球场」开始</p>
      </div>

      <table v-else class="table">
        <thead>
          <tr>
            <th>排序</th>
            <th>球场名称</th>
            <th>地址</th>
            <th>经纬度</th>
            <th>引用</th>
            <th>预定配置</th>
            <th>状态</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="c in list" :key="c.id">
            <td data-label="排序">{{ c.sort }}</td>
            <td class="name-cell" data-label="球场名称">{{ c.name }}<span v-if="!c.enabled" class="tag-disabled">已停用</span></td>
            <td class="sub" data-label="地址">{{ c.address || '—' }}</td>
            <td class="sub" data-label="经纬度">
              <span v-if="c.lat != null && c.lng != null">{{ c.lat.toFixed(5) }}, {{ c.lng.toFixed(5) }}</span>
              <span v-else>—</span>
            </td>
            <td class="sub" data-label="引用">{{ refText(c) }}</td>
            <td class="sub" data-label="预定">
              <template v-if="c.bookingEnabled">
                {{ c.openTime }}–{{ c.closeTime }} · {{ c.slotMinutes }} 分钟 · 提前 {{ c.bookingDaysAhead }} 天
                <span class="booked-count">{{ c.bookingCount }} 个待约</span>
              </template>
              <span v-else>未开放预定</span>
            </td>
            <td data-label="状态">
              <span :class="['tag', c.enabled ? 'ok' : 'off']">{{ c.enabled ? '启用' : '停用' }}</span>
            </td>
            <td class="actions">
              <button class="btn" :disabled="togglingId === c.id || deletingId === c.id" @click="openEdit(c)">编辑</button>
              <button
                class="btn"
                :class="c.enabled ? 'warn' : 'primary'"
                :disabled="togglingId === c.id || deletingId === c.id"
                @click="handleToggle(c)"
              >
                <LoadingSpinner v-if="togglingId === c.id" :size="12" :light="!c.enabled" label="" />
                {{ c.enabled ? '停用' : '启用' }}
              </button>
              <button
                class="btn danger"
                :disabled="togglingId === c.id || deletingId === c.id || refCount(c) > 0"
                :title="refCount(c) > 0 ? '已被业务数据引用，请改为停用' : '删除场地'"
                @click="handleDelete(c)"
              >
                <LoadingSpinner v-if="deletingId === c.id" :size="12" light label="" />
                删除
              </button>
            </td>
          </tr>
          <tr v-if="list.length === 0">
            <td colspan="8" class="empty">还没有球场场地，点右上角 + 新增</td>
          </tr>
        </tbody>
      </table>
    </section>

    <!-- 新增 / 编辑弹框 -->
    <Transition name="modal-mask">
      <div v-if="modalOpen" class="mask" @click.self="closeModal">
        <Transition name="modal-pop" appear>
          <div v-if="modalOpen" class="modal">
            <div class="modal-head">
              <h3>{{ editingId ? '编辑球场' : '新增球场' }}</h3>
              <button class="close" @click="closeModal">×</button>
            </div>
            <div class="form">
              <label class="field">
                <span>球场名称 *</span>
                <input v-model="form.name" placeholder="例如：健康城羽毛球馆" maxlength="64" />
              </label>
              <label class="field">
                <span>地址</span>
                <input v-model="form.address" placeholder="可选，如 XX市XX区XX路" maxlength="255" />
              </label>
              <div class="row">
                <label class="field half">
                  <span>纬度</span>
                  <input v-model="form.lat" placeholder="可选" />
                </label>
                <label class="field half">
                  <span>经度</span>
                  <input v-model="form.lng" placeholder="可选" />
                </label>
              </div>
              <div class="row">
                <label class="field half">
                  <span>排序（越小越前）</span>
                  <input type="number" v-model.number="form.sort" />
                </label>
                <label class="field half">
                  <span>状态</span>
                  <select v-model.number="form.enabled">
                    <option :value="1">启用</option>
                    <option :value="0">停用</option>
                  </select>
                </label>
              </div>

              <div class="section-label">预定设置</div>
              <div class="row">
                <label class="field half">
                  <span>开放开始</span>
                  <input type="time" v-model="form.openTime" />
                </label>
                <label class="field half">
                  <span>开放结束</span>
                  <input type="time" v-model="form.closeTime" />
                </label>
              </div>
              <div class="row">
                <label class="field half">
                  <span>每场时长（分钟）</span>
                  <input type="number" min="15" max="240" step="15" v-model.number="form.slotMinutes" />
                </label>
                <label class="field half">
                  <span>可提前（天）</span>
                  <input type="number" min="0" max="30" v-model.number="form.bookingDaysAhead" />
                </label>
              </div>
              <label class="field">
                <span>开放线上预定</span>
                <select v-model.number="form.bookingEnabled">
                  <option :value="1">开放（社员可自助预定）</option>
                  <option :value="0">不开放（仅作为球局场地）</option>
                </select>
              </label>
            </div>
            <div class="modal-foot">
              <button class="btn" @click="closeModal">取消</button>
              <button class="btn primary" :disabled="saving" @click="handleSave">
                <LoadingSpinner v-if="saving" :size="13" light label="" />
                {{ saving ? '保存中…' : '保存' }}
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
.admin-page { min-height: 100vh; background: #faf7f0; padding: 24px 28px 48px; max-width: 1200px; margin: 0 auto; }
.top { display: flex; align-items: center; gap: 16px; margin-bottom: 24px; }
.top h1 { font-size: 20px; font-weight: 700; color: #1a2e2a; margin: 0; }
.back { background: none; border: none; color: #14665b; font-size: 14px; cursor: pointer; transition: transform .15s ease; }
.back:hover { color: #0e4a43; }
.back:active { transform: translateX(-2px); }
.add-btn { margin-left: auto; }
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; border: none; border-radius: 8px; padding: 7px 14px; cursor: pointer; font-size: 13px; font-weight: 600; background: #e3e8e6; color: #1a2e2a; transition: background .2s ease, box-shadow .2s ease, transform .1s ease; }
.btn.primary { background: #14665b; color: #fff; }
.btn.primary:hover:not(:disabled) { background: #0e5249; box-shadow: 0 3px 10px rgba(20,102,91,.22); }
.btn.danger { background: #b33a2e; color: #fff; }
.btn.danger:hover:not(:disabled) { background: #9a3127; box-shadow: 0 3px 10px rgba(179,58,46,.22); }
.btn.warn { background: #7a4f1b; color: #fff; }
.btn.warn:hover:not(:disabled) { background: #674217; box-shadow: 0 3px 10px rgba(122,79,27,.22); }
.btn:not(.primary):not(.danger):not(.warn):hover:not(:disabled) { background: #d3dad7; }
.btn:active:not(:disabled) { transform: scale(.97); }
.btn:disabled { opacity: .6; cursor: not-allowed; }
.btn.danger:disabled { background: #d9d6cf; color: #8a9a96; }

.denied { text-align: center; padding: 60px 20px; color: #1a2e2a; }
.denied h2 { margin: 0 0 12px; }
.denied p { color: #5a726d; margin-bottom: 24px; }

.table { width: 100%; border-collapse: separate; border-spacing: 0; background: #fff; border-radius: 12px; overflow: hidden; box-shadow: 0 2px 8px rgba(20,102,91,.08); }
.table th, .table td { padding: 12px 14px; border-bottom: 1px solid #f0efea; font-size: 13px; text-align: left; }
.table thead th { background: #f1f5f3; color: #5a726d; font-weight: 600; font-size: 12px; }
.table tbody tr { transition: background .15s ease; }
.table tbody tr:hover { background: #f7faf9; }
.table tbody tr:last-child td { border-bottom: none; }
.name-cell { font-weight: 600; color: #1a2e2a; }
.sub { color: #5a726d; font-size: 12px; }
.actions { text-align: right; display: flex; gap: 6px; justify-content: flex-end; }
.tag { font-size: 11px; padding: 2px 8px; border-radius: 4px; }
.tag.ok { background: #e0f1ec; color: #14665b; }
.tag.off { background: #f0efea; color: #5a726d; }
.tag-disabled { margin-left: 6px; font-size: 10px; background: #b33a2e; color: #fff; padding: 1px 6px; border-radius: 4px; font-weight: 500; }
.booked-count { display: inline-block; margin-left: 6px; padding: 1px 6px; border-radius: 4px; background: #e0f1ec; color: #14665b; }
.section-label { font-size: 12px; font-weight: 700; color: #1a2e2a; border-top: 1px solid #f0efea; padding-top: 14px; }
.loading, .error, .empty { padding: 40px; text-align: center; color: #5a726d; }
.error { color: #b33a2e; }

.mask { position: fixed; inset: 0; background: rgba(26,46,42,.45); backdrop-filter: blur(2px); -webkit-backdrop-filter: blur(2px); display: flex; align-items: center; justify-content: center; z-index: 999; }
.modal-mask-enter-active, .modal-mask-leave-active { transition: opacity .22s ease; }
.modal-mask-enter-from, .modal-mask-leave-to { opacity: 0; }
.modal-pop-enter-active { transition: transform .28s cubic-bezier(.2,.8,.2,1), opacity .22s ease; }
.modal-pop-leave-active { transition: transform .18s ease-in, opacity .18s ease-in; }
.modal-pop-enter-from { opacity: 0; transform: translateY(16px) scale(.97); }
.modal-pop-leave-to { opacity: 0; transform: translateY(6px) scale(.985); }
.modal { width: 460px; max-width: 92vw; background: #fff; border-radius: 14px; overflow: hidden; }
.modal-head { padding: 16px 20px; border-bottom: 1px solid #f0efea; display: flex; align-items: center; justify-content: space-between; }
.modal-head h3 { margin: 0; font-size: 15px; font-weight: 700; color: #1a2e2a; }
.close { background: none; border: none; font-size: 20px; cursor: pointer; color: #5a726d; width: 28px; height: 28px; border-radius: 6px; line-height: 1; transition: background .15s ease, color .15s ease; }
.close:hover { background: #f1f5f3; color: #1a2e2a; }
.form { padding: 20px; display: flex; flex-direction: column; gap: 14px; }
.field { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: #5a726d; }
.field span { font-weight: 500; }
.field input, .field select { padding: 8px 12px; border: 1px solid #e3e8e6; border-radius: 8px; font-size: 14px; color: #1a2e2a; transition: border-color .15s ease, box-shadow .15s ease; }
.field input:focus, .field select:focus { outline: none; border-color: #14665b; box-shadow: 0 0 0 3px rgba(20,102,91,.12); }
.row { display: flex; gap: 12px; }
.field.half { flex: 1; }
.modal-foot { padding: 14px 20px; border-top: 1px solid #f0efea; display: flex; justify-content: flex-end; gap: 10px; }

/* ===== 手机适配（≤640px） ===== */
@media (max-width: 640px) {
  .admin-page { padding: 16px 14px 40px; }
  .top { flex-wrap: wrap; gap: 10px; margin-bottom: 16px; }
  .top h1 { font-size: 18px; order: 2; flex-basis: 100%; }
  .back { order: 1; }
  .add-btn { order: 3; margin-left: 0; flex: 1; }

  .table thead { display: none; }
  .table, .table tbody, .table tr, .table td { display: block; width: 100%; }
  .table { background: transparent; box-shadow: none; border-radius: 0; }
  .table tbody { display: flex; flex-direction: column; gap: 10px; }
  .table tr {
    background: #fff; border-radius: 12px; padding: 4px 0;
    box-shadow: 0 2px 8px rgba(20,102,91,.08);
  }
  .table td {
    display: flex; align-items: center; justify-content: space-between;
    gap: 12px; padding: 8px 14px; border-bottom: 1px solid #f4f1ea;
    font-size: 13px;
  }
  .table td:last-child { border-bottom: none; }
  .table td::before {
    content: attr(data-label);
    color: #5a726d; font-size: 12px; font-weight: 600; flex-shrink: 0;
  }
  .table td.name-cell::before { display: none; }
  .table td.name-cell { justify-content: flex-start; }
  .table td.actions {
    flex-direction: row; flex-wrap: wrap; justify-content: flex-end;
    gap: 6px; padding-top: 10px;
  }
  .table td.actions::before { display: none; }
  .table td.actions .btn { flex: 1; min-width: 70px; }
  .table td.empty { display: block; text-align: center; padding: 32px 16px; }
  .table td.empty::before { display: none; }

  .row { flex-direction: column; gap: 14px; }
  .modal { width: 92vw; }
  .modal-head { padding: 14px 16px; }
  .form { padding: 16px; }
  .modal-foot { padding: 12px 16px; flex-direction: column-reverse; }
  .modal-foot .btn { width: 100%; }
}
</style>
