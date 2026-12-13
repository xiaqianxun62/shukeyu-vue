<!-- 球友装备管理：球拍/球鞋/球线/手胶/球包等装备条目的增删改，数据落库 -->
<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useAuth } from '../composables/useAuth'
import { useFeedback } from '../composables/useFeedback'
import FeedbackHost from '../components/ui/FeedbackHost.vue'
import { resolveUrl } from '../api/http'
import { imageToGltfUrl } from '../utils/imageToGltf'
import { uploadNoticeMedia } from '../api/settings'
import {
  listGearItemsForManage,
  createGearItem,
  updateGearItem,
  deleteGearItem,
  importGearItems,
  batchUpdateGearModelUrls,
  GEAR_CATEGORY_ORDER,
  type GearItem,
  type GearPayload,
  type GearImportItemPayload,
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

const keyword = ref('')
const categoryFilter = ref('all')
const brandFilter = ref('all')
const enabledFilter = ref<'all' | '1' | '0'>('all')
const detail = ref<GearItem | null>(null)
const detailPhotoIndex = ref(0)
const generatedModelUrl = ref<string | null>(null)
const detailModelSrc = computed(() =>
  detail.value?.modelUrl ? resolveUrl(detail.value.modelUrl) : generatedModelUrl.value,
)
watch(detail, (item) => {
  generatedModelUrl.value = null
  if (item && !item.modelUrl && itemPhotos(item).length) {
    void imageToGltfUrl(itemPhotos(item)[0])
      .then((url) => {
        if (detail.value?.id === item.id) generatedModelUrl.value = url
      })
      .catch(() => {
        /* 生成失败时回退到图片展示 */
      })
  }
})

const detailPhotos = computed<string[]>(() => detail.value ? itemPhotos(detail.value) : [])

const brands = computed(() =>
  [...new Set(items.value.map((i) => (i.brand || '').trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'zh-CN')),
)

const filteredItems = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  return items.value.filter((item) => {
    if (categoryFilter.value !== 'all' && item.category !== categoryFilter.value) return false
    if (brandFilter.value !== 'all' && (item.brand || '').trim() !== brandFilter.value) return false
    if (enabledFilter.value !== 'all') {
      const enabled = item.enabled === 1 ? '1' : '0'
      if (enabled !== enabledFilter.value) return false
    }
    if (!kw) return true
    return [item.name, item.brand, item.model, item.category, item.description, item.price]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(kw))
  })
})

const page = ref(1)
const pageSize = 12
const totalPages = computed(() => Math.max(1, Math.ceil(filteredItems.value.length / pageSize)))
const pagedItems = computed(() =>
  filteredItems.value.slice((page.value - 1) * pageSize, page.value * pageSize),
)

watch([keyword, categoryFilter, brandFilter, enabledFilter], () => { page.value = 1 })

function goPage(target: number): void {
  if (target < 1 || target > totalPages.value || target === page.value) return
  page.value = target
}

const editing = ref(false)
const editingId = ref<number | null>(null)
const draft = ref<GearPayload & { id?: number }>(emptyDraft())
const photoInput = ref<HTMLInputElement | null>(null)
const jsonInput = ref<HTMLInputElement | null>(null)
const modelUrlInput = ref<HTMLInputElement | null>(null)
const importing = ref(false)
const batchModelUpdating = ref(false)

/** 已知分类 + 数据里已有的自定义分类 */
const categories = computed(() => {
  const set = new Set(GEAR_CATEGORY_ORDER)
  items.value.forEach((i) => i.category && set.add(i.category))
  return [...set]
})

function emptyDraft(): GearPayload & { id?: number } {
  return { category: '球拍', name: '', brand: '', model: '', skuCode: '', series: '', originPlace: '', description: '', price: '', link: '', photos: '', modelUrl: '', sort: 0, tileSize: '1x1', enabled: 1 }
}

const photoList = computed<string[]>(() =>
  (draft.value.photos || '').split('\n').map((s) => s.trim()).filter(Boolean),
)

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    items.value = await listGearItemsForManage()
    if (page.value > totalPages.value) page.value = totalPages.value
  } catch (e) {
    error.value = e instanceof Error ? e.message : '加载失败'
  } finally {
    loading.value = false
  }
}

function pickImportValue(row: Record<string, unknown>, ...keys: string[]): string | null {
  for (const key of keys) {
    const value = row[key]
    if (value === null || value === undefined) continue
    const text = String(value).trim()
    if (text) return text
  }
  return null
}

function pickImportPhotoUrl(raw: Record<string, unknown>): string | null {
  const url = pickImportValue(raw, 'photoUrl', '图片URL', '图片')
  if (url && /\.(png|jpe?g|webp|gif)(\?|$)/i.test(url)) return url

  // 川崎这份 JSON 的「图片URL」实际指向整本 PDF 目录，真正的商品图在「图片文件」。
  const file = pickImportValue(raw, '图片文件', 'photoFile')
  return file ? `/uploads/${encodeURIComponent(file)}` : url
}

function normalizeImportItem(raw: Record<string, unknown>): GearImportItemPayload {
  return {
    category: pickImportValue(raw, 'category', '分类'),
    name: pickImportValue(raw, 'name', '装备名称'),
    brand: pickImportValue(raw, 'brand', '品牌'),
    model: pickImportValue(raw, 'model', '型号'),
    skuCode: pickImportValue(raw, 'skuCode', '商品代码'),
    series: pickImportValue(raw, 'series', '系列'),
    originPlace: pickImportValue(raw, 'originPlace', '产地'),
    description: pickImportValue(raw, 'description', '简介'),
    price: pickImportValue(raw, 'price', '参考价格'),
    link: pickImportValue(raw, 'link', '参考链接'),
    photoUrl: pickImportPhotoUrl(raw),
  }
}

async function handleJsonImport(e: Event): Promise<void> {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  importing.value = true
  try {
    const parsed: unknown = JSON.parse(await file.text())
    if (!Array.isArray(parsed)) throw new Error('JSON 根节点必须是数组')
    const payload = (parsed as Record<string, unknown>[]).map(normalizeImportItem)
    if (!payload.length) throw new Error('JSON 数组为空')

    const overwrite = await fb.confirm({
      title: '导入装备 JSON',
      message: `共 ${payload.length} 条。按商品代码匹配已存在条目时要如何处理？`,
      detail: ['覆盖导入：更新已有条目并合并图片', '仅新增：跳过已存在条目'],
      confirmText: '覆盖导入',
      cancelText: '仅新增',
    })

    const chunkSize = 1000
    const summary = {
      total: 0,
      created: 0,
      updated: 0,
      skipped: 0,
      failed: 0,
      failures: [] as { index: number; name: string | null; reason: string }[],
    }

    for (let offset = 0; offset < payload.length; offset += chunkSize) {
      const chunk = payload.slice(offset, offset + chunkSize)
      const part = await importGearItems(chunk, overwrite)
      summary.total += part.total
      summary.created += part.created
      summary.updated += part.updated
      summary.skipped += part.skipped
      summary.failed += part.failed
      summary.failures.push(
        ...part.failures.map((f) => ({ ...f, index: f.index + offset })),
      )
    }

    await load()
    await fb.alert(
      '导入完成',
      `共 ${summary.total} 条：新增 ${summary.created}，更新 ${summary.updated}，跳过 ${summary.skipped}，失败 ${summary.failed}`,
      summary.failures.slice(0, 10).map((f) => `第 ${f.index} 条 ${f.name || '未命名'}：${f.reason}`),
    )
  } catch (err) {
    fb.toast.error(err instanceof Error ? err.message : '导入失败')
  } finally {
    importing.value = false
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
    skuCode: item.skuCode || '',
    series: item.series || '',
    originPlace: item.originPlace || '',
    description: item.description || '',
    price: item.price || '',
    link: item.link || '',
    photos: item.photos || '',
    modelUrl: item.modelUrl || '',
    sort: item.sort,
    tileSize: item.tileSize || '1x1',
    enabled: item.enabled,
  }
  editing.value = true
}

function closeEditor(): void { editing.value = false }

function itemPhotos(item: GearItem): string[] {
  return (item.photos || '').split('\n').map((s) => s.trim()).filter(Boolean)
}

function openDetail(item: GearItem): void {
  detail.value = item
  detailPhotoIndex.value = 0
}

function closeDetail(): void {
  detail.value = null
}

function resetFilters(): void {
  keyword.value = ''
  categoryFilter.value = 'all'
  brandFilter.value = 'all'
  enabledFilter.value = 'all'
  page.value = 1
}

function openReferenceLink(item: GearItem): void {
  const url = (item.link || '').trim()
  if (!/^https?:\/\//i.test(url)) {
    fb.toast.error('该装备没有有效的参考链接')
    return
  }
  window.open(url, '_blank', 'noopener,noreferrer')
}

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
    skuCode: (d.skuCode || '').trim(),
    series: (d.series || '').trim(),
    originPlace: (d.originPlace || '').trim(),
    description: (d.description || '').trim(),
    price: (d.price || '').trim(),
    link: (d.link || '').trim(),
    photos: (d.photos || '').trim(),
    modelUrl: (d.modelUrl || '').trim(),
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
async function handleBatchModelUrls(e: Event): Promise<void> {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  batchModelUpdating.value = true
  try {
    const parsed: unknown = JSON.parse(await file.text())
    if (!Array.isArray(parsed)) throw new Error('JSON 根节点必须是数组')
    const payload = parsed as { id?: number; skuCode?: string; modelUrl?: string }[]
    const items = payload
      .filter((row) => row && row.modelUrl)
      .map((row) => ({ id: row.id, skuCode: row.skuCode, modelUrl: String(row.modelUrl) }))
    if (!items.length) throw new Error('JSON 中没有可回填的 modelUrl')
    const result = await batchUpdateGearModelUrls(items)
    await load()
    await fb.alert(
      '批量回填完成',
      `更新 ${result.updated} 条，跳过 ${result.skipped} 条，失败 ${result.failed} 条`,
      (result.failures || []).slice(0, 10),
    )
  } catch (err) {
    fb.toast.error(err instanceof Error ? err.message : '批量回填失败')
  } finally {
    batchModelUpdating.value = false
  }
}

async function toggleEnabled(item: GearItem): Promise<void> {
  try {
    await updateGearItem(item.id, {
      category: item.category,
      name: item.name,
      brand: item.brand || '',
      model: item.model || '',
      skuCode: item.skuCode || '',
      series: item.series || '',
      originPlace: item.originPlace || '',
      description: item.description || '',
      price: item.price || '',
      link: item.link || '',
      photos: item.photos || '',
      modelUrl: item.modelUrl || '',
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

function ensureModelViewer(): void {
  if (document.querySelector('script[data-model-viewer]')) return
  const script = document.createElement('script')
  script.type = 'module'
  script.src = 'https://ajax.googleapis.com/ajax/libs/model-viewer/3.5.0/model-viewer.min.js'
  script.dataset.modelViewer = 'true'
  document.head.appendChild(script)
}

onMounted(() => {
  ensureModelViewer()
  void load()
})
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
          <p class="hint">共 {{ items.length }} 件装备 · 当前筛选 {{ filteredItems.length }} 件 · 第 {{ page }}/{{ totalPages }} 页</p>
          <button type="button" class="btn" :disabled="importing || loading" @click="jsonInput?.click()">
            <LoadingSpinner v-if="importing" :size="12" label="" />
            导入 JSON
          </button>
          <button type="button" class="btn primary" :disabled="loading" @click="openAdd">+ 新增装备</button>
          <input ref="jsonInput" type="file" accept=".json,application/json" hidden @change="handleJsonImport" />
          <button type="button" class="btn" :disabled="batchModelUpdating || loading" @click="modelUrlInput?.click()">
            <LoadingSpinner v-if="batchModelUpdating" :size="12" label="" />
            批量回填 3D URL
          </button>
          <input ref="modelUrlInput" type="file" accept=".json,application/json" hidden @change="handleBatchModelUrls" />
        </div>

        <div class="filter-bar">
          <input v-model="keyword" class="filter-input" type="search" placeholder="搜索名称 / 品牌 / 型号 / 描述" />
          <select v-model="categoryFilter" class="filter-select" aria-label="分类筛选">
            <option value="all">全部分类</option>
            <option v-for="c in categories" :key="c" :value="c">{{ c }}</option>
          </select>
          <select v-model="brandFilter" class="filter-select" aria-label="品牌筛选">
            <option value="all">全部品牌</option>
            <option v-for="b in brands" :key="b" :value="b">{{ b }}</option>
          </select>
          <select v-model="enabledFilter" class="filter-select" aria-label="展示状态筛选">
            <option value="all">全部状态</option>
            <option value="1">展示中</option>
            <option value="0">已隐藏</option>
          </select>
          <button class="btn sm" @click="resetFilters">重置</button>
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
        <div v-else-if="filteredItems.length === 0" class="admin-state">
          <p class="admin-state-text">没有符合筛选条件的装备</p>
          <button class="btn" @click="resetFilters">清除筛选</button>
        </div>

        <div v-else class="item-list">
          <div v-for="item in pagedItems" :key="item.id" class="item-card" :class="{ off: item.enabled !== 1 }">
            <button class="item-photo item-photo-btn" type="button" aria-label="查看装备详情" @click="openDetail(item)">
              <img v-if="(item.photos || '').split('\n')[0]?.trim()" :src="resolveUrl((item.photos || '').split('\n')[0].trim())" :alt="item.name" loading="lazy" />
              <div v-else class="photo-placeholder">无图</div>
            </button>
            <button class="item-main item-main-btn" type="button" @click="openDetail(item)">
              <div class="item-head">
                <span class="cat">{{ item.category }}</span>
                <strong>{{ item.name }}</strong>
                <span v-if="item.tileSize && item.tileSize !== '1x1'" class="tag size">{{ item.tileSize }}</span>
                <span v-if="item.enabled !== 1" class="tag off">已隐藏</span>
              </div>
              <p class="item-sub">{{ [item.brand, item.model].filter(Boolean).join(' · ') || '—' }}<span v-if="item.price"> · {{ item.price }}</span></p>
              <p v-if="item.description" class="item-desc">{{ item.description }}</p>
            </button>
            <div class="item-actions">
              <button class="btn sm" @click="openDetail(item)">详情</button>
              <button class="btn sm" @click="toggleEnabled(item)">{{ item.enabled === 1 ? '隐藏' : '展示' }}</button>
              <button class="btn sm" @click="openEdit(item)">编辑</button>
              <button class="btn sm danger" @click="remove(item)">删除</button>
            </div>
          </div>
        </div>

        <nav v-if="filteredItems.length > pageSize" class="admin-pager" aria-label="装备管理分页">
          <button class="btn sm" :disabled="page <= 1" @click="goPage(page - 1)">上一页</button>
          <span>第 {{ page }} / {{ totalPages }} 页 · 本页 {{ pagedItems.length }} 件</span>
          <button class="btn sm" :disabled="page >= totalPages" @click="goPage(page + 1)">下一页</button>
        </nav>
      </template>
    </section>

    <!-- 详情弹窗 -->
    <div v-if="detail" class="modal-mask" @click.self="closeDetail">
      <div class="modal detail-modal" role="dialog" aria-modal="true" :aria-label="detail.name">
        <div class="detail-head">
          <div class="detail-heading">
            <span class="detail-eyebrow">GEAR DETAIL · {{ detail.category }}</span>
            <h2>{{ detail.name }}</h2>
            <p>{{ [detail.brand, detail.model].filter(Boolean).join(' · ') || '装备详情' }}</p>
          </div>
          <button class="detail-close" type="button" aria-label="关闭详情" @click="closeDetail">×</button>
        </div>

        <div class="detail-body">
          <div class="detail-main">
            <div class="detail-gallery">
              <div class="detail-hero">
                <model-viewer
                  v-if="detailModelSrc"
                  :src="detailModelSrc"
                  camera-controls
                  auto-rotate
                  shadow-intensity="1"
                  style="width: 100%; height: 100%;"
                ></model-viewer>
                <img
                  v-else-if="detailPhotos.length"
                  :src="resolveUrl(detailPhotos[detailPhotoIndex] || detailPhotos[0])"
                  :alt="detail.name"
                />
                <div v-else class="detail-hero-empty">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" />
                  </svg>
                  <span>暂无图片</span>
                </div>
              </div>
              <div v-if="detailPhotos.length > 1" class="detail-thumbs">
                <button
                  v-for="(p, i) in detailPhotos"
                  :key="p"
                  type="button"
                  class="detail-thumb"
                  :class="{ active: i === detailPhotoIndex }"
                  :aria-label="`查看第 ${i + 1} 张图片`"
                  @click="detailPhotoIndex = i"
                >
                  <img :src="resolveUrl(p)" :alt="detail.name" loading="lazy" />
                </button>
              </div>
            </div>

            <div class="detail-info">
              <div class="detail-price-row">
                <span>参考价格</span>
                <strong>{{ detail.price || '暂无价格' }}</strong>
              </div>

              <div class="detail-chip-row">
                <span class="detail-chip">{{ detail.category }}</span>
                <span class="detail-chip" :class="{ muted: detail.enabled !== 1 }">
                  {{ detail.enabled === 1 ? '展示中' : '已隐藏' }}
                </span>
                <span class="detail-chip soft">卡片 {{ detail.tileSize || '1x1' }}</span>
              </div>

              <div class="detail-section">
                <h3>基础信息</h3>
                <div class="detail-grid">
                  <div class="detail-field"><span>品牌</span><strong>{{ detail.brand || '—' }}</strong></div>
                  <div class="detail-field"><span>型号</span><strong>{{ detail.model || '—' }}</strong></div>
                  <div class="detail-field"><span>卡片尺寸</span><strong>{{ detail.tileSize || '1x1' }}</strong></div>
                  <div class="detail-field"><span>排序</span><strong>{{ detail.sort }}</strong></div>
                </div>
              </div>
            </div>
          </div>

          <div class="detail-bottom">
            <div class="detail-section">
              <h3>装备简介</h3>
              <p class="detail-desc">{{ detail.description || '暂无简介' }}</p>
            </div>
            <div class="detail-link-box">
              <span>参考链接</span>
              <strong>{{ detail.link || '暂无参考链接' }}</strong>
            </div>
          </div>
        </div>

        <div class="modal-actions detail-actions">
          <button class="btn" @click="closeDetail">关闭</button>
          <button class="btn primary" :disabled="!detail.link" @click="openReferenceLink(detail)">
            打开参考链接
          </button>
        </div>
      </div>
    </div>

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
          <label for="gear-model-url">3D 模型 URL（可选，glb/gltf）</label>
          <input id="gear-model-url" v-model="draft.modelUrl" placeholder="https://.../model.glb" />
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
.toolbar { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
.hint { flex: 1; margin: 0; color: #5a726d; font-size: 12px; }
.filter-bar { display: flex; align-items: center; gap: 10px; margin-bottom: 18px; padding: 12px; background: #fff; border-radius: 12px; box-shadow: 0 2px 8px rgba(20,102,91,.06); }
.filter-input, .filter-select { height: 34px; padding: 0 10px; border: 1px solid #dfe6e3; border-radius: 8px; background: #fff; color: #1a2e2a; font-size: 13px; font-family: inherit; }
.filter-input { flex: 1; min-width: 180px; }
.filter-select { min-width: 130px; }
.filter-input:focus, .filter-select:focus { outline: none; border-color: #14665b; box-shadow: 0 0 0 3px rgba(20,102,91,.12); }

.item-photo-btn { padding: 0; border: none; cursor: pointer; }
.item-main-btn { padding: 0; border: none; background: transparent; text-align: left; font-family: inherit; cursor: pointer; }
.item-main-btn:hover .item-head strong { color: #14665b; }
.item-actions .btn.sm { min-width: 44px; }

.modal.detail-modal { width: 100%; max-width: 920px; max-height: 92vh; padding: 0; overflow: hidden; }
.detail-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin: 0; padding: 22px 24px 18px; background: linear-gradient(135deg, #eef6f3 0%, #faf7f0 100%); border-bottom: 1px solid #e2ede9; }
.detail-heading { min-width: 0; }
.detail-eyebrow { display: inline-block; color: #2e8b57; font-size: 11px; font-weight: 800; letter-spacing: 0.12em; }
.detail-heading h2 { margin: 6px 0 4px; font-size: 20px; line-height: 1.35; color: #1a2e2a; overflow-wrap: anywhere; }
.detail-heading p { margin: 0; color: #5a726d; font-size: 12px; overflow-wrap: anywhere; }
.detail-close { flex-shrink: 0; width: 32px; height: 32px; border: none; border-radius: 50%; background: rgba(255,255,255,.72); color: #5a726d; font-size: 22px; line-height: 1; cursor: pointer; }
.detail-close:hover { background: #fff; color: #14665b; }
.detail-body { display: flex; flex-direction: column; max-height: calc(92vh - 150px); overflow-y: auto; }
.detail-main { display: grid; grid-template-columns: minmax(180px, 260px) minmax(0, 1fr); flex-shrink: 0; }
.detail-gallery { display: flex; flex-direction: column; justify-content: center; padding: 0px; background: #f4f7f5; border-right: 1px solid #eef4f1; }
.detail-hero { position: relative; display: flex; align-items: center; justify-content: center; width: 100%; aspect-ratio: 1 / 1; border-radius: 16px; overflow: hidden; background: #fff; box-shadow: 0 8px 24px rgba(20,102,91,.10); }
.detail-hero img { width: 100%; height: 100%; object-fit: contain; padding: 14px; }
.detail-hero-empty { display: flex; flex-direction: column; align-items: center; gap: 8px; color: #9aa8a4; font-size: 12px; }
.detail-hero-empty svg { width: 40px; height: 40px; }
.detail-gallery-tag { position: absolute; left: 12px; top: 12px; padding: 4px 10px; border-radius: 999px; background: rgba(20,102,91,.9); color: #fff; font-size: 11px; font-weight: 700; }
.detail-thumbs { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-top: 12px; }
.detail-thumb { width: 58px; height: 58px; padding: 0; border: 2px solid transparent; border-radius: 10px; overflow: hidden; background: #fff; cursor: pointer; }
.detail-thumb.active { border-color: #14665b; }
.detail-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.detail-info { padding: 20px; }
.detail-bottom { padding: 0 20px 20px; }
.detail-price-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 14px; border-radius: 12px; background: #fff8dd; }
.detail-price-row span { color: #8a6d1a; font-size: 12px; font-weight: 600; }
.detail-price-row strong { color: #8a6d1a; font-size: 18px; }
.detail-chip-row { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0 18px; }
.detail-chip { padding: 5px 10px; border-radius: 999px; background: #e0f1ec; color: #14665b; font-size: 12px; font-weight: 700; }
.detail-chip.muted { background: #f0efea; color: #5a726d; }
.detail-chip.soft { background: #f6f3ea; color: #8a6d1a; }
.detail-section { margin-top: 16px; }
.detail-section h3 { display: flex; align-items: center; gap: 8px; margin: 0 0 10px; font-size: 14px; color: #1a2e2a; }
.detail-section h3::before { content: ''; width: 3px; height: 14px; border-radius: 2px; background: #14665b; }
.detail-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.detail-field { padding: 10px 12px; border: 1px solid #eef4f1; border-radius: 10px; background: #fff; }
.detail-field span { display: block; margin-bottom: 4px; color: #5a726d; font-size: 11px; }
.detail-field strong { display: block; color: #1a2e2a; font-size: 13px; overflow-wrap: anywhere; }
.detail-desc { margin: 0; padding: 12px 14px; border: 1px solid #eef4f1; border-radius: 10px; background: #fff; color: #5a726d; font-size: 13px; line-height: 1.7; white-space: pre-wrap; }
.detail-link-box { margin-top: 16px; padding: 12px 14px; border: 1px dashed #c5d3cd; border-radius: 10px; background: #faf7f0; }
.detail-link-box span { color: #5a726d; font-size: 11px; font-weight: 600; }
.detail-link-box strong { display: block; margin-top: 4px; color: #14665b; font-size: 12px; font-weight: 600; overflow-wrap: anywhere; }
.detail-actions { padding: 14px 24px; border-top: 1px solid #f0efea; background: #fff; }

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
.admin-pager { display: flex; align-items: center; justify-content: center; gap: 14px; margin-top: 18px; color: #5a726d; font-size: 12px; }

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
  .filter-bar { flex-wrap: wrap; }
  .filter-input { flex-basis: 100%; }
  .filter-select { flex: 1; }
  .detail-body { height: auto; }
  .detail-main { grid-template-columns: 1fr; }
  .detail-gallery { padding: 16px; border-right: none; border-bottom: 1px solid #eef4f1; }
  .detail-info { padding: 16px; }
  .detail-bottom { padding: 0 16px 16px; }
  .detail-grid { grid-template-columns: 1fr; }
  .detail-head { padding: 18px 16px 14px; }
  .detail-heading h2 { font-size: 17px; }
  .detail-actions { padding: 12px 16px; }
  .modal { padding: 18px; }
  .modal.detail-modal { padding: 0; }
  .field-row { flex-direction: column; gap: 0; }
}
</style>
