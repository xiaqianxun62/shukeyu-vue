<!-- 球友装备管理：球拍/球鞋/球线/手胶/球包等装备条目的增删改，数据落库 -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useAuth } from '../composables/useAuth'
import { useFeedback } from '../composables/useFeedback'
import FeedbackHost from '../components/ui/FeedbackHost.vue'
import { resolveUrl } from '../api/http'
import { uploadNoticeMedia } from '../api/settings'
import {
  listGearItemsForManage,
  createGearItem,
  updateGearItem,
  deleteGearItem,
  GEAR_CATEGORY_ORDER,
  type GearItem,
  type GearPayload,
} from '../api/gear'
import LoadingSpinner from '../components/ui/LoadingSpinner.vue'

const emit = defineEmits<{ back: [] }>()
const { isLoggedIn, has } = useAuth()
const fb = useFeedback()

const canAccess = computed(() => isLoggedIn.value && has('settings:manage'))
const loading = ref(true)
const saving = ref(false)
const uploading = ref(false)
const error = ref('')
const items = ref<GearItem[]>([])

const editing = ref(false)
const editingId = ref<number | null>(null)
const draft = ref<GearPayload & { id?: number }>(emptyDraft())
const photoInput = ref<HTMLInputElement | null>(null)

/** 已知分类 + 数据里已有的自定义分类 */
const categories = computed(() => {
  const set = new Set(GEAR_CATEGORY_ORDER)
  items.value.forEach((i) => i.category && set.add(i.category))
  return [...set]
})

function emptyDraft(): GearPayload & { id?: number } {
  return { category: '球拍', name: '', brand: '', model: '', description: '', price: '', link: '', photos: '', sort: 0, tileSize: '1x1', enabled: 1 }
}

const photoList = computed<string[]>(() =>
  (draft.value.photos || '').split('\n').map((s) => s.trim()).filter(Boolean),
)

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    items.value = await listGearItemsForManage()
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

function openEdit(item: GearItem): void {
  editingId.value = item.id
  draft.value = {
    id: item.id,
    category: item.category,
    name: item.name,
    brand: item.brand || '',
    model: item.model || '',
    description: item.description || '',
    price: item.price || '',
    link: item.link || '',
    photos: item.photos || '',
    sort: item.sort,
    tileSize: item.tileSize || '1x1',
    enabled: item.enabled,
  }
  editing.value = true
}

function closeEditor(): void { editing.value = false }

function addPhoto(url: string): void {
  draft.value.photos = [...photoList.value, url].join('\n')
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

async function saveItem(): Promise<void> {
  const d = draft.value
  if (!d.category?.trim()) { fb.toast.error('请选择分类'); return }
  if (!d.name?.trim()) { fb.toast.error('请填写装备名称'); return }
  const payload: GearPayload = {
    category: d.category.trim(),
    name: d.name.trim(),
    brand: (d.brand || '').trim(),
    model: (d.model || '').trim(),
    description: (d.description || '').trim(),
    price: (d.price || '').trim(),
    link: (d.link || '').trim(),
    photos: (d.photos || '').trim(),
    sort: d.sort ?? 0,
    tileSize: d.tileSize || '1x1',
    enabled: d.enabled ?? 1,
  }
  saving.value = true
  try {
    if (editingId.value === null) {
      await createGearItem(payload)
      fb.toast.success('已新增装备')
    } else {
      await updateGearItem(editingId.value, payload)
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

async function remove(item: GearItem): Promise<void> {
  const ok = await fb.confirm({
    title: '删除装备条目',
    message: `确定删除「${item.name}」吗？`,
    confirmText: '删除',
    danger: true,
  })
  if (!ok) return
  try {
    await deleteGearItem(item.id)
    fb.toast.success('已删除')
    await load()
  } catch (e) {
    fb.toast.error(e instanceof Error ? e.message : '删除失败')
  }
}

/** 快速切换展示状态（保存即落库） */
async function toggleEnabled(item: GearItem): Promise<void> {
  try {
    await updateGearItem(item.id, {
      category: item.category,
      name: item.name,
      brand: item.brand || '',
      model: item.model || '',
      description: item.description || '',
      price: item.price || '',
      link: item.link || '',
      photos: item.photos || '',
      sort: item.sort,
      tileSize: item.tileSize || '1x1',
      enabled: item.enabled === 1 ? 0 : 1,
    })
    fb.toast.success(item.enabled === 1 ? '已隐藏' : '已展示')
    await load()
  } catch (e) {
    fb.toast.error(e instanceof Error ? e.message : '操作失败')
  }
}

onMounted(load)
</script>

<template>
  <div class="admin-page">
    <header class="top">
      <button class="back" @click="emit('back')">← 返回官网</button>
      <h1>球友装备管理</h1>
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
          <p class="hint">共 {{ items.length }} 件装备 · 首页按分类分组展示，可直接切换展示状态</p>
          <button class="btn primary" :disabled="loading" @click="openAdd">+ 新增装备</button>
        </div>

        <div v-if="loading" class="admin-state"><p class="admin-state-text">加载中…</p></div>
        <div v-else-if="items.length === 0" class="admin-state">
          <span class="admin-state-ic">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M4 6h16M4 12h16M4 18h10" />
            </svg>
          </span>
          <p class="admin-state-text">还没有装备条目，点「新增装备」开始</p>
        </div>

        <div v-else class="item-list">
          <div v-for="item in items" :key="item.id" class="item-card" :class="{ off: item.enabled !== 1 }">
            <div class="item-photo">
              <img v-if="(item.photos || '').split('\n')[0]?.trim()" :src="resolveUrl((item.photos || '').split('\n')[0].trim())" :alt="item.name" loading="lazy" />
              <div v-else class="photo-placeholder">无图</div>
            </div>
            <div class="item-main">
              <div class="item-head">
                <span class="cat">{{ item.category }}</span>
                <strong>{{ item.name }}</strong>
                <span v-if="item.tileSize && item.tileSize !== '1x1'" class="tag size">{{ item.tileSize }}</span>
                <span v-if="item.enabled !== 1" class="tag off">已隐藏</span>
              </div>
              <p class="item-sub">{{ [item.brand, item.model].filter(Boolean).join(' · ') || '—' }}<span v-if="item.price"> · {{ item.price }}</span></p>
              <p v-if="item.description" class="item-desc">{{ item.description }}</p>
            </div>
            <div class="item-actions">
              <button class="btn sm" @click="toggleEnabled(item)">{{ item.enabled === 1 ? '隐藏' : '展示' }}</button>
              <button class="btn sm" @click="openEdit(item)">编辑</button>
              <button class="btn sm danger" @click="remove(item)">删除</button>
            </div>
          </div>
        </div>
      </template>
    </section>

    <!-- 编辑弹窗 -->
    <div v-if="editing" class="modal-mask" @click.self="closeEditor">
      <div class="modal" role="dialog" aria-modal="true" aria-label="编辑装备">
        <h2>{{ editingId === null ? '新增装备' : '编辑装备' }}</h2>
        <div class="field-row">
          <div class="field">
            <label for="gear-cat">分类</label>
            <select id="gear-cat" v-model="draft.category">
              <option v-for="c in categories" :key="c" :value="c">{{ c }}</option>
            </select>
          </div>
          <div class="field">
            <label for="gear-name">装备名称</label>
            <input id="gear-name" v-model="draft.name" placeholder="如：尤尼克斯 AX100ZZ" />
          </div>
        </div>
        <div class="field-row">
          <div class="field">
            <label for="gear-brand">品牌</label>
            <input id="gear-brand" v-model="draft.brand" placeholder="如：YONEX" />
          </div>
          <div class="field">
            <label for="gear-model">型号</label>
            <input id="gear-model" v-model="draft.model" placeholder="如：ARCSABER 11" />
          </div>
        </div>
        <div class="field-row">
          <div class="field">
            <label for="gear-price">参考价格</label>
            <input id="gear-price" v-model="draft.price" placeholder="如：¥1200 左右" />
          </div>
          <div class="field">
            <label for="gear-sort">排序（越小越靠前）</label>
            <input id="gear-sort" v-model.number="draft.sort" type="number" />
          </div>
        </div>
        <div class="field">
          <label for="gear-size">卡片尺寸（便当盒布局）</label>
          <select id="gear-size" v-model="draft.tileSize">
            <option value="1x1">1×1 普通格</option>
            <option value="2x1">2×1 宽格</option>
            <option value="2x2">2×2 主推大卡（整屏最多一张）</option>
          </select>
        </div>
        <div class="field">
          <label for="gear-desc">简介 / 特点</label>
          <textarea id="gear-desc" v-model="draft.description" rows="3" placeholder="装备特点、适合人群等"></textarea>
        </div>
        <div class="field">
          <label for="gear-link">参考链接（可选）</label>
          <input id="gear-link" v-model="draft.link" placeholder="https://..." />
        </div>
        <div class="field">
          <label>装备图片</label>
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
        <label class="switch-row">
          <input v-model.number="draft.enabled" type="checkbox" :true-value="1" :false-value="0" />
          <span>在官网首页展示</span>
        </label>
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
.admin-page { min-height: 100vh; background: #faf7f0; padding: 24px 28px 48px; max-width: 1000px; margin: 0 auto; }
.top { display: flex; align-items: center; gap: 16px; margin-bottom: 24px; }
.top h1 { font-size: 20px; font-weight: 700; color: #1a2e2a; margin: 0; }
.back { background: none; border: none; color: #14665b; font-size: 14px; cursor: pointer; }
.back:hover { color: #0e4a43; }
.refresh-btn { margin-left: auto; }
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; border: none; border-radius: 8px; padding: 7px 14px; cursor: pointer; font-size: 13px; font-weight: 600; background: #e3e8e6; color: #1a2e2a; font-family: inherit; transition: background .2s ease, transform .1s ease; }
.btn:hover:not(:disabled) { background: #d3dad7; }
.btn.primary { background: #14665b; color: #fff; }
.btn.primary:hover:not(:disabled) { background: #0e5249; }
.btn.sm { padding: 5px 9px; font-size: 12px; }
.btn.danger { background: #f3e3e3; color: #a0522d; }
.btn:disabled { opacity: .5; cursor: not-allowed; }

.denied { text-align: center; padding: 60px 20px; color: #1a2e2a; }
.denied h2 { margin: 0 0 12px; }
.denied p { color: #5a726d; margin-bottom: 24px; }
.toolbar { display: flex; align-items: center; gap: 10px; margin-bottom: 18px; }
.hint { flex: 1; margin: 0; color: #5a726d; font-size: 12px; }

.item-list { display: flex; flex-direction: column; gap: 10px; }
.item-card { display: flex; align-items: center; gap: 14px; background: #fff; border-radius: 12px; padding: 12px 14px; box-shadow: 0 2px 8px rgba(20,102,91,.08); }
.item-card.off { opacity: .6; }
.item-photo { flex-shrink: 0; width: 64px; height: 64px; border-radius: 10px; overflow: hidden; background: #f1f5f3; }
.item-photo img { width: 100%; height: 100%; object-fit: cover; display: block; }
.photo-placeholder { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; color: #5a726d; font-size: 11px; }
.item-main { flex: 1; min-width: 0; }
.item-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.item-head strong { font-size: 14px; color: #1a2e2a; }
.cat { font-size: 11px; padding: 2px 8px; border-radius: 4px; background: #e0f1ec; color: #14665b; }
.tag.off { font-size: 11px; padding: 2px 8px; border-radius: 4px; background: #f0efea; color: #5a726d; }
.tag.size { font-size: 11px; padding: 2px 8px; border-radius: 4px; background: #fdf6dc; color: #8a6d1a; }
.item-sub { margin: 4px 0 0; font-size: 12px; color: #5a726d; }
.item-desc { margin: 3px 0 0; font-size: 12px; color: #5a726d; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.item-actions { display: flex; gap: 6px; flex-shrink: 0; }

.modal-mask { position: fixed; inset: 0; background: rgba(26,46,42,.45); display: flex; align-items: center; justify-content: center; z-index: 500; padding: 16px; }
.modal { width: 100%; max-width: 600px; max-height: 90vh; overflow-y: auto; background: #fff; border-radius: 16px; padding: 24px; box-shadow: 0 16px 48px rgba(20,102,91,.2); }
.modal h2 { margin: 0 0 18px; font-size: 17px; color: #1a2e2a; }
.field-row { display: flex; gap: 12px; }
.field-row .field { flex: 1; min-width: 0; }
.field { display: flex; flex-direction: column; gap: 6px; margin-bottom: 14px; }
.field label { font-size: 13px; font-weight: 600; color: #1a2e2a; }
.field input, .field textarea, .field select { width: 100%; padding: 9px 12px; border: 1px solid #e3e8e6; border-radius: 8px; font-size: 13px; font-family: inherit; color: #1a2e2a; background: #fff; resize: vertical; }
.field input:focus, .field textarea:focus, .field select:focus { outline: none; border-color: #14665b; box-shadow: 0 0 0 3px rgba(20,102,91,.12); }
.photo-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)); gap: 10px; }
.photo-item { position: relative; aspect-ratio: 1; border-radius: 10px; overflow: hidden; box-shadow: 0 2px 8px rgba(20,102,91,.08); }
.photo-item img { width: 100%; height: 100%; object-fit: cover; display: block; }
.photo-del { position: absolute; top: 6px; right: 6px; width: 22px; height: 22px; border: none; border-radius: 50%; background: rgba(26,46,42,.6); color: #fff; font-size: 14px; line-height: 1; cursor: pointer; }
.photo-add { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; aspect-ratio: 1; border: 1px dashed #c5d3cd; border-radius: 10px; background: #faf7f0; color: #5a726d; font-size: 12px; font-family: inherit; cursor: pointer; }
.photo-add:hover:not(:disabled) { border-color: #14665b; color: #14665b; }
.photo-add svg { width: 22px; height: 22px; }
.hidden-input { display: none; }
.switch-row { display: flex; align-items: center; gap: 8px; margin-bottom: 14px; font-size: 13px; color: #1a2e2a; cursor: pointer; }
.switch-row input { width: 15px; height: 15px; accent-color: #14665b; }
.modal-actions { display: flex; justify-content: flex-end; gap: 10px; padding-top: 8px; border-top: 1px solid #f0efea; }

@media (max-width: 640px) {
  .admin-page { padding: 16px 14px 40px; }
  .top { flex-wrap: wrap; gap: 10px; }
  .top h1 { order: 2; flex-basis: 100%; }
  .back { order: 1; }
  .refresh-btn { order: 3; margin-left: 0; flex: 1; }
  .item-card { flex-wrap: wrap; }
  .item-actions { margin-left: auto; }
  .modal { padding: 18px; }
  .field-row { flex-direction: column; gap: 0; }
}
</style>
