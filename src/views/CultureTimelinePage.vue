<!-- 事件时间线管理：按日期记录俱乐部事件（创立/获奖/赛事等），条目内含标题与图片，即时落库 -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useAuth } from '../composables/useAuth'
import { useFeedback } from '../composables/useFeedback'
import FeedbackHost from '../components/ui/FeedbackHost.vue'
import { resolveUrl } from '../api/http'
import { uploadNoticeMedia } from '../api/settings'
import {
  listCultureTimeline,
  createCultureTimelineItem,
  updateCultureTimelineItem,
  deleteCultureTimelineItem,
  type CultureTimelineItem,
  type CultureTimelinePayload,
} from '../api/cultureTimeline'
import LoadingSpinner from '../components/ui/LoadingSpinner.vue'

const emit = defineEmits<{ back: [] }>()
const { isLoggedIn, has } = useAuth()
const fb = useFeedback()

const canAccess = computed(() => isLoggedIn.value && has('settings:manage'))

const loading = ref(true)
const saving = ref(false)
const error = ref('')
const items = ref<CultureTimelineItem[]>([])

/** 事件条目（含事件日期、标题、描述、标签、图片），保存后首页事件时间线自动更新 */
/** 编辑器：null = 关闭；editingId 为 null 表示新增 */
const editing = ref(false)
const editingId = ref<number | null>(null)
const draft = ref<CultureTimelinePayload & { id?: number }>(emptyDraft())
const uploading = ref(false)
const photoInput = ref<HTMLInputElement | null>(null)

function emptyDraft(): CultureTimelinePayload & { id?: number } {
  return { eventDate: new Date().toISOString().slice(0, 10), title: '', description: '', tag: '', photos: '' }
}

const photoList = computed<string[]>(() =>
  (draft.value.photos || '').split('\n').map((s) => s.trim()).filter(Boolean),
)

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    items.value = await listCultureTimeline()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '加载失败'
  } finally {
    loading.value = false
  }
}

function openAdd(): void {
  editingId.value = null
  draft.value = emptyDraft()
  editing.value = true
}

function openEdit(item: CultureTimelineItem): void {
  editingId.value = item.id
  draft.value = {
    id: item.id,
    eventDate: item.eventDate,
    title: item.title,
    description: item.description || '',
    tag: item.tag || '',
    photos: item.photos || '',
  }
  editing.value = true
}

function closeEditor(): void {
  editing.value = false
}

function addPhoto(url: string): void {
  const lines = photoList.value
  lines.push(url)
  draft.value.photos = lines.join('\n')
}

function removePhoto(url: string): void {
  draft.value.photos = photoList.value.filter((p) => p !== url).join('\n')
}

async function handleUpload(e: Event): Promise<void> {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  uploading.value = true
  try {
    const { mediaUrl } = await uploadNoticeMedia(file)
    addPhoto(mediaUrl)
    fb.toast.success('图片已上传')
  } catch (err) {
    fb.toast.error(err instanceof Error ? err.message : '上传失败')
  } finally {
    uploading.value = false
    input.value = ''
  }
}

/** 保存（新增或编辑）即时写库 */
async function saveItem(): Promise<void> {
  const d = draft.value
  if (!d.eventDate) { fb.toast.error('请选择日期'); return }
  if (!d.title.trim()) { fb.toast.error('请填写事件标题'); return }
  const payload: CultureTimelinePayload = {
    eventDate: d.eventDate,
    title: d.title.trim(),
    description: (d.description || '').trim(),
    tag: (d.tag || '').trim(),
    photos: (d.photos || '').trim(),
  }
  saving.value = true
  try {
    if (editingId.value === null) {
      await createCultureTimelineItem(payload)
      fb.toast.success('已新增')
    } else {
      await updateCultureTimelineItem(editingId.value, payload)
      fb.toast.success('已保存')
    }
    editing.value = false
    await load()
  } catch (e) {
    fb.toast.error(e instanceof Error ? e.message : '保存失败')
  } finally {
    saving.value = false
  }
}

async function remove(item: CultureTimelineItem): Promise<void> {
  const ok = await fb.confirm({
    title: '删除时间线条目',
    message: `确定删除「${item.title}」吗？`,
    confirmText: '删除',
    danger: true,
  })
  if (!ok) return
  try {
    await deleteCultureTimelineItem(item.id)
    fb.toast.success('已删除')
    await load()
  } catch (e) {
    fb.toast.error(e instanceof Error ? e.message : '删除失败')
  }
}

/** YYYY-MM-DD → 2026年11月30日 */
function formatDate(date: string): string {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(date || '')
  if (!m) return date || '—'
  return `${m[1]}年${Number(m[2])}月${m[3] ? Number(m[3]) + '日' : ''}`
}

onMounted(load)
</script>

<template>
  <div class="admin-page">
    <header class="top">
      <button class="back" @click="emit('back')">← 返回官网</button>
      <h1>事件时间线</h1>
      <button class="btn primary refresh-btn" :disabled="loading" @click="load">
        <LoadingSpinner v-if="loading" :size="12" light label="" />
        刷新
      </button>
    </header>

    <section v-if="!canAccess" class="denied">
      <h2>需要管理员权限</h2>
      <p>请用管理员账号登录后再访问此页面。</p>
      <button class="btn primary" @click="emit('back')">返回</button>
    </section>

    <section v-else class="content">
      <div v-if="error" class="admin-state">
        <span class="admin-state-ic err">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.4v.1" />
          </svg>
        </span>
        <p class="admin-state-text">{{ error }}</p>
        <button class="btn primary" @click="load">重新加载</button>
      </div>

      <template v-else>
        <div class="toolbar">
          <p class="hint">每个条目含标题与图片，保存后官网首页时间线自动更新</p>
          <button class="btn primary" :disabled="loading" @click="openAdd">+ 新增条目</button>
        </div>

        <div v-if="loading" class="admin-state"><p class="admin-state-text">加载中…</p></div>

        <div v-else-if="items.length === 0" class="admin-state">
          <span class="admin-state-ic">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M4 6h16M4 12h16M4 18h10" />
            </svg>
          </span>
          <p class="admin-state-text">还没有时间线条目，点「新增条目」开始</p>
        </div>

        <div v-else class="item-list">
          <div v-for="item in items" :key="item.id" class="item-card">
            <div class="item-date">{{ formatDate(item.eventDate) }}</div>
            <div class="item-main">
              <div class="item-head">
                <strong>{{ item.title }}</strong>
                <span v-if="item.tag" class="tag">{{ item.tag }}</span>
              </div>
              <p v-if="item.description" class="item-desc">{{ item.description }}</p>
              <div v-if="item.photos" class="item-photos">
                <img v-for="p in item.photos.split('\n').map(s => s.trim()).filter(Boolean)" :key="p" :src="resolveUrl(p)" :alt="item.title" loading="lazy" />
              </div>
            </div>
            <div class="item-actions">
              <button class="btn sm" @click="openEdit(item)">编辑</button>
              <button class="btn sm danger" @click="remove(item)">删除</button>
            </div>
          </div>
        </div>
      </template>
    </section>

    <!-- 编辑弹窗：标题与图片在同一个板块 -->
    <div v-if="editing" class="modal-mask" @click.self="closeEditor">
      <div class="modal" role="dialog" aria-modal="true" aria-label="编辑时间线条目">
        <h2>{{ editingId === null ? '新增时间线条目' : '编辑时间线条目' }}</h2>
        <div class="field-row">
          <div class="field">
            <label for="tl-date">日期</label>
            <input id="tl-date" v-model="draft.eventDate" type="date" />
          </div>
          <div class="field">
            <label for="tl-title">事件标题</label>
            <input id="tl-title" v-model="draft.title" placeholder="如：俱乐部成立" />
          </div>
        </div>
        <div class="field">
          <label for="tl-tag">标签（可选）</label>
          <input id="tl-tag" v-model="draft.tag" placeholder="如：里程碑 / 赛事 / 日常" />
        </div>
        <div class="field">
          <label for="tl-desc">描述</label>
          <textarea id="tl-desc" v-model="draft.description" rows="3" placeholder="简述这一事件"></textarea>
        </div>
        <div class="field">
          <label>图片（与标题同条目展示）</label>
          <div class="photo-grid">
            <div v-for="p in photoList" :key="p" class="photo-item">
              <img :src="resolveUrl(p)" :alt="p" loading="lazy" />
              <button type="button" class="photo-del" aria-label="删除照片" @click="removePhoto(p)">×</button>
            </div>
            <button type="button" class="photo-add" :disabled="uploading" @click="photoInput?.click()">
              <LoadingSpinner v-if="uploading" :size="14" label="" />
              <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 5v14M5 12h14" />
              </svg>
              <span>{{ uploading ? '上传中…' : '上传图片' }}</span>
            </button>
          </div>
          <input ref="photoInput" type="file" accept="image/*" class="hidden-input" @change="handleUpload" />
        </div>
        <div class="modal-actions">
          <button class="btn" @click="closeEditor">取消</button>
          <button class="btn primary" :disabled="saving" @click="saveItem">
            <LoadingSpinner v-if="saving" :size="12" light label="" />
            保存
          </button>
        </div>
      </div>
    </div>
  </div>
  <FeedbackHost />
</template>

<style scoped>
.admin-page { min-height: 100vh; background: #faf7f0; padding: 24px 28px 48px; max-width: 900px; margin: 0 auto; }
.top { display: flex; align-items: center; gap: 16px; margin-bottom: 24px; }
.top h1 { font-size: 20px; font-weight: 700; color: #1a2e2a; margin: 0; }
.back { background: none; border: none; color: #14665b; font-size: 14px; cursor: pointer; transition: transform .15s ease; }
.back:hover { color: #0e4a43; }
.back:active { transform: translateX(-2px); }
.refresh-btn { margin-left: auto; }
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; border: none; border-radius: 8px; padding: 7px 14px; cursor: pointer; font-size: 13px; font-weight: 600; background: #e3e8e6; color: #1a2e2a; transition: background .2s ease, box-shadow .2s ease, transform .1s ease; font-family: inherit; }
.btn:not(.primary):hover:not(:disabled) { background: #d3dad7; }
.btn.primary { background: #14665b; color: #fff; }
.btn.primary:hover:not(:disabled) { background: #0e5249; box-shadow: 0 3px 10px rgba(20,102,91,.22); }
.btn:active:not(:disabled) { transform: scale(.97); }
.btn:disabled { opacity: .5; cursor: not-allowed; }
.btn.sm { padding: 5px 10px; font-size: 12px; }
.btn.danger { background: #f3e3e3; color: #a0522d; }
.btn.danger:hover:not(:disabled) { background: #ecd4d4; }

.denied { text-align: center; padding: 60px 20px; color: #1a2e2a; }
.denied h2 { margin: 0 0 12px; }
.denied p { color: #5a726d; margin-bottom: 24px; }

.toolbar { display: flex; align-items: center; gap: 10px; margin-bottom: 18px; flex-wrap: wrap; }
.hint { flex: 1; min-width: 200px; margin: 0; color: #5a726d; font-size: 12px; }

.item-list { display: flex; flex-direction: column; gap: 10px; }
.item-card { display: flex; align-items: flex-start; gap: 14px; background: #fff; border-radius: 12px; padding: 14px 16px; box-shadow: 0 2px 8px rgba(20,102,91,.08); }
.item-date { flex-shrink: 0; width: 110px; font-size: 13px; font-weight: 700; color: #14665b; font-variant-numeric: tabular-nums; padding-top: 2px; }
.item-main { flex: 1; min-width: 0; }
.item-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.item-head strong { font-size: 14px; color: #1a2e2a; }
.item-desc { margin: 5px 0 0; font-size: 12px; line-height: 1.7; color: #5a726d; white-space: pre-wrap; }
.tag { display: inline-block; font-size: 11px; padding: 2px 8px; border-radius: 4px; background: #fdf6dc; color: #8a6d1a; white-space: nowrap; }
.item-photos { display: flex; gap: 8px; margin-top: 8px; flex-wrap: wrap; }
.item-photos img { width: 64px; height: 64px; object-fit: cover; border-radius: 8px; }
.item-actions { display: flex; gap: 6px; flex-shrink: 0; }

.modal-mask { position: fixed; inset: 0; background: rgba(26,46,42,.45); display: flex; align-items: center; justify-content: center; z-index: 500; padding: 16px; }
.modal { width: 100%; max-width: 560px; max-height: 90vh; overflow-y: auto; background: #fff; border-radius: 16px; padding: 24px; box-shadow: 0 16px 48px rgba(20,102,91,.2); }
.modal h2 { margin: 0 0 18px; font-size: 17px; color: #1a2e2a; }
.field-row { display: flex; gap: 12px; }
.field-row .field { flex: 1; min-width: 0; }
.field { display: flex; flex-direction: column; gap: 6px; margin-bottom: 14px; }
.field label { font-size: 13px; font-weight: 600; color: #1a2e2a; }
.field input, .field textarea { width: 100%; padding: 9px 12px; border: 1px solid #e3e8e6; border-radius: 8px; font-size: 13px; font-family: inherit; color: #1a2e2a; background: #fff; resize: vertical; }
.field input:focus, .field textarea:focus { outline: none; border-color: #14665b; box-shadow: 0 0 0 3px rgba(20,102,91,.12); }
.photo-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)); gap: 10px; }
.photo-item { position: relative; aspect-ratio: 1; border-radius: 10px; overflow: hidden; box-shadow: 0 2px 8px rgba(20,102,91,.08); }
.photo-item img { width: 100%; height: 100%; object-fit: cover; display: block; }
.photo-del { position: absolute; top: 6px; right: 6px; width: 22px; height: 22px; border: none; border-radius: 50%; background: rgba(26,46,42,.6); color: #fff; font-size: 14px; line-height: 1; cursor: pointer; transition: background .15s ease; }
.photo-del:hover { background: rgba(160,82,45,.85); }
.photo-add { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; aspect-ratio: 1; border: 1px dashed #c5d3cd; border-radius: 10px; background: #faf7f0; color: #5a726d; font-size: 12px; font-family: inherit; cursor: pointer; transition: border-color .15s ease, color .15s ease; }
.photo-add:hover:not(:disabled) { border-color: #14665b; color: #14665b; }
.photo-add:disabled { opacity: .6; cursor: not-allowed; }
.photo-add svg { width: 22px; height: 22px; }
.hidden-input { display: none; }

.modal-actions { display: flex; justify-content: flex-end; gap: 10px; padding-top: 8px; border-top: 1px solid #f0efea; }

@media (max-width: 640px) {
  .admin-page { padding: 16px 14px 40px; }
  .top { flex-wrap: wrap; gap: 10px; margin-bottom: 16px; }
  .top h1 { font-size: 18px; order: 2; flex-basis: 100%; }
  .back { order: 1; }
  .refresh-btn { order: 3; margin-left: 0; flex: 1; }
  .item-card { flex-wrap: wrap; gap: 8px 12px; }
  .item-date { width: auto; }
  .item-actions { margin-left: auto; }
  .modal { padding: 18px; }
  .field-row { flex-direction: column; gap: 0; }
}
</style>
