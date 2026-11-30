<!-- 球友装备墙 -->
<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { listGearItems, GEAR_CATEGORY_ORDER, type GearItem } from '../api/gear'
import {
  listUserGear,
  createUserGear,
  updateUserGear,
  deleteUserGear,
  reorderUserGear,
  uploadUserGearPhoto,
  type UserGearItem,
  type UserGearPayload,
} from '../api/userGear'
import { useAuth } from '../composables/useAuth'
import { useFeedback } from '../composables/useFeedback'
import FeedbackHost from './ui/FeedbackHost.vue'
import SmartImage from './SmartImage.vue'

const emit = defineEmits<{ login: [] }>()
const { isLoggedIn } = useAuth()
const fb = useFeedback()

/* ================= 公共装备墙 ================= */
const items = ref<GearItem[]>([])
const loading = ref(true)
const failed = ref(false)

const CATEGORY_ORDER = GEAR_CATEGORY_ORDER

/** 分类筛选：全部 + 数据中出现的分类 */
const activeCategory = ref('全部')
const categories = computed(() => {
  const set = new Set<string>()
  items.value.forEach((i) => i.category && set.add(i.category))
  const list = [...set].sort((a, b) => {
    const ia = CATEGORY_ORDER.indexOf(a)
    const ib = CATEGORY_ORDER.indexOf(b)
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib)
  })
  return ['全部', ...list]
})

const shown = computed(() =>
  activeCategory.value === '全部'
    ? items.value
    : items.value.filter((i) => i.category === activeCategory.value),
)

/** 便当盒尺寸：按管理端 tileSize；整屏最多一张 2x2 锚点卡，其余 2x2 降级为 2x1，
 *  且最后一张不跨行避免整行只剩一张卡；单分类筛选时同样降级。 */
const tiles = computed(() => {
  const list = shown.value
  const filtered = activeCategory.value !== '全部'
  let anchorUsed = false
  return list.map((item, idx) => {
    let size = item.tileSize || '1x1'
    let anchor = false
    if (size === '2x2') {
      if (!filtered && !anchorUsed && list.length >= 4 && idx < list.length - 1) {
        anchor = true
        anchorUsed = true
      } else {
        size = '2x1'
      }
    }
    return { item, size, anchor }
  })
})

function photos(item: { photos?: string | null }): string[] {
  return (item.photos || '').split('\n').map((s) => s.trim()).filter(Boolean)
}

/* ================= 我的装备墙 ================= */
const myItems = ref<UserGearItem[]>([])
const myLoading = ref(false)

const myCategories = computed<string[]>(() => {
  const set = new Set<string>(GEAR_CATEGORY_ORDER)
  myItems.value.forEach((i) => i.category && set.add(i.category))
  return [...set]
})
const groupedMyItems = computed<Record<string, UserGearItem[]>>(() => {
  const map: Record<string, UserGearItem[]> = {}
  myCategories.value.forEach((c) => { map[c] = [] })
  myItems.value.forEach((i) => {
    const key = i.category || '其他'
    if (!map[key]) map[key] = []
    map[key].push(i)
  })
  return map
})

async function loadMy(): Promise<void> {
  if (!isLoggedIn.value) {
    myItems.value = []
    return
  }
  myLoading.value = true
  try {
    myItems.value = await listUserGear()
  } catch (e) {
    fb.toast.error(e instanceof Error ? e.message : '我的装备加载失败')
  } finally {
    myLoading.value = false
  }
}

watch(isLoggedIn, () => { void loadMy() })

/* ---------- 图片选择器 / 自定义表单弹窗 ---------- */
const pickerOpen = ref(false)
const pickerTab = ref<'library' | 'custom'>('library')
const pickerCategory = ref(GEAR_CATEGORY_ORDER[0])
const keyword = ref('')
const libraryItems = ref<GearItem[]>([])
const libraryLoading = ref(false)
const selectedGearId = ref<number | null>(null)
const editingId = ref<number | null>(null)
const saving = ref(false)
const uploading = ref(false)
const customFileInput = ref<HTMLInputElement | null>(null)

const form = ref({ name: '', brand: '', model: '', price: '', link: '', description: '', photos: '' })
const formPhotos = computed<string[]>(() => photos(form.value))

function resetForm(item?: UserGearItem): void {
  form.value = {
    name: item?.name || '',
    brand: item?.brand || '',
    model: item?.model || '',
    price: item?.price || '',
    link: item?.link || '',
    description: item?.description || '',
    photos: item?.photos || '',
  }
}

function openAdd(category: string): void {
  editingId.value = null
  pickerTab.value = 'library'
  pickerCategory.value = category || GEAR_CATEGORY_ORDER[0]
  keyword.value = ''
  selectedGearId.value = null
  resetForm()
  pickerOpen.value = true
  void searchLibrary()
}

function openEdit(item: UserGearItem): void {
  editingId.value = item.id
  pickerCategory.value = item.category
  pickerTab.value = 'custom'
  resetForm(item)
  pickerOpen.value = true
}

function closePicker(): void {
  pickerOpen.value = false
}

function switchTab(tab: 'library' | 'custom'): void {
  pickerTab.value = tab
  if (tab === 'library') void searchLibrary()
}

watch(pickerCategory, () => {
  if (pickerOpen.value && !editingId.value && pickerTab.value === 'library') void searchLibrary()
})

async function searchLibrary(): Promise<void> {
  libraryLoading.value = true
  try {
    libraryItems.value = await listGearItems(keyword.value, pickerCategory.value)
    selectedGearId.value = null
  } catch (e) {
    fb.toast.error(e instanceof Error ? e.message : '装备库加载失败')
    libraryItems.value = []
  } finally {
    libraryLoading.value = false
  }
}

function payloadBase(): UserGearPayload {
  return {
    category: pickerCategory.value,
    name: '',
    brand: (form.value.brand || '').trim(),
    model: (form.value.model || '').trim(),
    description: (form.value.description || '').trim(),
    price: (form.value.price || '').trim(),
    link: (form.value.link || '').trim(),
    photos: (form.value.photos || '').trim(),
  }
}

async function addFromLibrary(): Promise<void> {
  const gear = libraryItems.value.find((g) => g.id === selectedGearId.value)
  if (!gear) {
    fb.toast.error('请先选择一件装备')
    return
  }
  const payload: UserGearPayload = {
    ...payloadBase(),
    category: pickerCategory.value,
    name: gear.name,
    brand: gear.brand || '',
    model: gear.model || '',
    description: gear.description || '',
    price: gear.price || '',
    link: gear.link || '',
    photos: gear.photos || '',
    source: 'library',
    sourceGearId: gear.id,
    sort: groupedMyItems.value[pickerCategory.value]?.length || 0,
  }
  await submit(payload, '已添加到我的装备')
}

async function saveCustom(): Promise<void> {
  const name = (form.value.name || '').trim()
  if (!name) {
    fb.toast.error('请填写装备名称')
    return
  }
  const original = editingId.value ? myItems.value.find((i) => i.id === editingId.value) : null
  const payload: UserGearPayload = {
    ...payloadBase(),
    name,
    source: original?.source || 'custom',
    sourceGearId: original?.sourceGearId ?? null,
  }
  await submit(payload, editingId.value ? '装备已更新' : '已添加到我的装备')
}

async function submit(payload: UserGearPayload, successMsg: string): Promise<void> {
  saving.value = true
  try {
    if (editingId.value) {
      await updateUserGear(editingId.value, payload)
    } else {
      await createUserGear(payload)
    }
    await loadMy()
    closePicker()
    fb.toast.success(successMsg)
  } catch (e) {
    fb.toast.error(e instanceof Error ? e.message : '保存失败')
  } finally {
    saving.value = false
  }
}

function addPhoto(url: string): void {
  form.value.photos = [...formPhotos.value, url].join('\n')
}
function removePhoto(url: string): void {
  form.value.photos = formPhotos.value.filter((p) => p !== url).join('\n')
}
function triggerUpload(): void {
  customFileInput.value?.click()
}
async function handleUpload(e: Event): Promise<void> {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  uploading.value = true
  try {
    const url = await uploadUserGearPhoto(file)
    addPhoto(url)
    fb.toast.success('图片已上传')
  } catch (err) {
    fb.toast.error(err instanceof Error ? err.message : '上传失败')
  } finally {
    uploading.value = false
    input.value = ''
  }
}

async function removeItem(item: UserGearItem): Promise<void> {
  const ok = await fb.confirm({
    title: '移除装备',
    message: `确定从「${item.category}」中移除「${item.name}」吗？`,
    confirmText: '移除',
    danger: true,
  })
  if (!ok) return
  try {
    await deleteUserGear(item.id)
    await loadMy()
    fb.toast.success('已移除')
  } catch (e) {
    fb.toast.error(e instanceof Error ? e.message : '移除失败')
  }
}

async function moveItem(category: string, index: number, delta: number): Promise<void> {
  const list = groupedMyItems.value[category] || []
  const target = index + delta
  if (target < 0 || target >= list.length) return
  const ids = list.map((i) => i.id)
  const [moved] = ids.splice(index, 1)
  ids.splice(target, 0, moved)
  try {
    await reorderUserGear(ids)
    await loadMy()
  } catch (e) {
    fb.toast.error(e instanceof Error ? e.message : '排序失败')
  }
}

onMounted(async () => {
  void loadMy()
  try {
    items.value = await listGearItems()
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <section id="gear-showcase" class="section section-alt">
    <div class="container">
      <header class="bento-head">
        <div>
          <p class="eyebrow">BADMINTON GEAR</p>
          <h2 class="display">装备墙</h2>
          <p class="desc">球拍、球鞋、球线、手胶、球包</p>
        </div>
        <div class="head-mark" aria-hidden="true">
          <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="24" cy="24" r="19" /><path d="M24 5v38M5 24h38M9.5 9.5l29 29M38.5 9.5l-29 29" />
          </svg>
        </div>
      </header>

      <!-- 我的装备墙：按分类分区，每区一个图片网格 -->
      <div class="mine-block">
        <div class="mine-head">
          <div>
            <p class="eyebrow">MY GEAR</p>
            <h3 class="mine-title">我的装备墙</h3>
            <p class="desc">按分类展示你的装备：从装备库一键选择，或上传自己的图片</p>
          </div>
          <button v-if="isLoggedIn" type="button" class="mine-add" @click="openAdd(GEAR_CATEGORY_ORDER[0])">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg>
            添加装备
          </button>
        </div>

        <div v-if="!isLoggedIn" class="mine-login">
          <p>登录后即可展示属于你的装备网格</p>
          <button type="button" class="btn-primary" @click="emit('login')">登录 / 注册</button>
        </div>

        <div v-else-if="myLoading" class="mine-loading">装备加载中…</div>

        <div v-else class="mine-groups">
          <div v-for="cat in myCategories" :key="cat" class="mine-group">
            <div class="group-head">
              <h4>
                <span class="group-dot" aria-hidden="true"></span>
                {{ cat }}
                <span class="group-count">{{ groupedMyItems[cat]?.length || 0 }}</span>
              </h4>
              <button type="button" class="group-add" @click="openAdd(cat)">+ 添加</button>
            </div>
            <div class="mine-grid">
              <article v-for="(it, idx) in groupedMyItems[cat]" :key="it.id" class="mine-card">
                <div class="mine-media">
                  <SmartImage v-if="photos(it).length" :src="photos(it)[0]" :alt="it.name" />
                  <div v-else class="media-empty">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                      <rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" />
                    </svg>
                    <span>暂无图片</span>
                  </div>
                  <span class="source-badge" :class="it.source">{{ it.source === 'library' ? '装备库' : '自定义' }}</span>
                </div>
                <div class="mine-info">
                  <div class="mine-name" :title="it.name">{{ it.name }}</div>
                  <div class="mine-sub">{{ [it.brand, it.model].filter(Boolean).join(' · ') || '未填写品牌型号' }}</div>
                </div>
                <div class="mine-actions">
                  <button type="button" class="group-action" title="前移" :disabled="idx === 0" @click="moveItem(cat, idx, -1)">←</button>
                  <button type="button" class="group-action" title="后移" :disabled="idx === (groupedMyItems[cat]?.length || 0) - 1" @click="moveItem(cat, idx, 1)">→</button>
                  <button type="button" class="group-action" title="编辑" @click="openEdit(it)">编辑</button>
                  <button type="button" class="group-action danger" title="移除" @click="removeItem(it)">移除</button>
                </div>
              </article>
              <button type="button" class="mine-card add-tile" @click="openAdd(cat)">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg>
                <span>添加{{ cat }}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- 分类筛选：沿用项目锚点风格，间隙与网格统一 16px -->
      <div v-if="!loading && categories.length > 1" class="filters" role="tablist" aria-label="装备分类">
        <button
          v-for="c in categories"
          :key="c"
          type="button"
          role="tab"
          class="filter"
          :class="{ active: activeCategory === c }"
          :aria-selected="activeCategory === c"
          @click="activeCategory = c"
        >{{ c }}</button>
      </div>

      <!-- 加载骨架 -->
      <div v-if="loading" class="bento-grid" aria-label="装备加载中">
        <div v-for="n in 6" :key="n" class="bento-card skeleton" :class="n === 1 ? 'span-2x2' : ''">
          <div class="sk-line sk-lg"></div><div class="sk-line sk-sm"></div>
        </div>
      </div>

      <!-- 便当盒网格（公共装备库，加载失败时不渲染） -->
      <div v-else-if="!failed && items.length" class="bento-grid">
        <article
          v-for="t in tiles"
          :key="t.item.id"
          class="bento-card"
          :class="[
            t.size === '2x2' ? 'span-2x2' : (t.size === '2x1' ? 'span-2x1' : ''),
            t.anchor ? 'anchor' : '',
          ]"
        >
          <div class="card-media">
            <SmartImage v-if="photos(t.item).length" :src="photos(t.item)[0]" :alt="t.item.name" />
            <div v-else class="media-empty">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                <rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" />
              </svg>
              <span>暂无图片</span>
            </div>
          </div>
          <div class="card-body">
            <div class="card-top">
              <span class="tag">{{ t.item.category }}</span>
              <span v-if="t.item.price" class="price">{{ t.item.price }}</span>
            </div>
            <h3 class="card-title">{{ t.item.name }}</h3>
            <p v-if="t.item.brand || t.item.model" class="card-sub">
              {{ [t.item.brand, t.item.model].filter(Boolean).join(' · ') }}
            </p>
            <p v-if="t.item.description" class="card-desc">{{ t.item.description }}</p>
            <a
              v-if="t.item.link"
              :href="t.item.link"
              target="_blank"
              rel="noopener noreferrer"
              class="card-action"
            >了解更多 <span aria-hidden="true">↗</span></a>
          </div>
        </article>
      </div>
    </div>

    <!-- 装备选择器 / 自定义上传弹窗 -->
    <Teleport to="body">
      <div v-if="pickerOpen" class="pick-mask" @click.self="closePicker">
        <div class="pick-modal" role="dialog" aria-modal="true" aria-label="添加装备">
          <div class="pick-head">
            <h3>{{ editingId ? '编辑装备' : '添加装备' }}</h3>
            <button type="button" class="pick-close" aria-label="关闭" @click="closePicker">×</button>
          </div>

          <div v-if="!editingId" class="pick-tabs" role="tablist">
            <button type="button" role="tab" :class="{ active: pickerTab === 'library' }" @click="switchTab('library')">从装备库选择</button>
            <button type="button" role="tab" :class="{ active: pickerTab === 'custom' }" @click="switchTab('custom')">自定义上传</button>
          </div>

          <div class="pick-body">
            <label class="field">
              <span>分类</span>
              <select v-model="pickerCategory" :disabled="!!editingId">
                <option v-for="c in GEAR_CATEGORY_ORDER" :key="c" :value="c">{{ c }}</option>
              </select>
            </label>

            <template v-if="pickerTab === 'library' && !editingId">
              <div class="search-row">
                <input v-model="keyword" type="search" placeholder="搜索装备名称 / 品牌 / 型号" @keyup.enter="searchLibrary" />
                <button type="button" class="btn-outline" @click="searchLibrary">搜索</button>
              </div>
              <div v-if="libraryLoading" class="lib-hint">装备库加载中…</div>
              <div v-else-if="!libraryItems.length" class="lib-hint">没有找到装备，可切换「自定义上传」添加</div>
              <div v-else class="lib-grid">
                <button
                  v-for="g in libraryItems"
                  :key="g.id"
                  type="button"
                  class="lib-card"
                  :class="{ selected: selectedGearId === g.id }"
                  @click="selectedGearId = g.id"
                >
                  <div class="lib-media">
                    <SmartImage v-if="photos(g).length" :src="photos(g)[0]" :alt="g.name" />
                    <div v-else class="media-empty">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                        <rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" />
                      </svg>
                    </div>
                  </div>
                  <span class="lib-name">{{ g.name }}</span>
                  <span class="lib-sub">{{ g.brand || g.category }}</span>
                </button>
              </div>
            </template>

            <template v-else>
              <label class="field">
                <span>装备名称 <em>*</em></span>
                <input v-model="form.name" maxlength="100" placeholder="如：尤尼克斯 AX100ZZ" />
              </label>
              <div class="field-row">
                <label class="field"><span>品牌</span><input v-model="form.brand" maxlength="64" placeholder="如：YONEX" /></label>
                <label class="field"><span>型号</span><input v-model="form.model" maxlength="100" placeholder="如：天斧 100ZZ" /></label>
              </div>
              <div class="field-row">
                <label class="field"><span>参考价格</span><input v-model="form.price" maxlength="32" placeholder="如 ¥1500 左右" /></label>
                <label class="field"><span>参考链接</span><input v-model="form.link" maxlength="255" placeholder="选填" /></label>
              </div>
              <label class="field">
                <span>简介</span>
                <textarea v-model="form.description" rows="2" maxlength="2000" placeholder="简单说说你的使用感受"></textarea>
              </label>
              <div class="field">
                <span>装备图片</span>
                <div class="photo-grid">
                  <div v-for="url in formPhotos" :key="url" class="photo-thumb">
                    <SmartImage :src="url" alt="装备图片" />
                    <button type="button" class="photo-remove" aria-label="移除图片" @click="removePhoto(url)">×</button>
                  </div>
                  <button type="button" class="photo-add" @click="triggerUpload">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg>
                    {{ uploading ? '上传中…' : '上传图片' }}
                  </button>
                </div>
                <input ref="customFileInput" type="file" accept="image/*" hidden @change="handleUpload" />
              </div>
            </template>
          </div>

          <div class="pick-foot">
            <button type="button" class="btn-ghost" @click="closePicker">取消</button>
            <button
              v-if="pickerTab === 'library' && !editingId"
              type="button"
              class="btn-primary"
              :disabled="!selectedGearId || saving"
              @click="addFromLibrary"
            >添加到我的装备</button>
            <button v-else type="button" class="btn-primary" :disabled="saving" @click="saveCustom">
              {{ editingId ? '保存修改' : '添加装备' }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <FeedbackHost />
  </section>
</template>

<style scoped>
.bento-head {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 16px;
  margin-bottom: 24px;
}
.eyebrow {
  margin: 0 0 8px; font-size: 12px; font-weight: 600; letter-spacing: 0.02em;
  color: #14665b; text-transform: uppercase;
}
.display {
  margin: 0; font-size: 24px; font-weight: 800; line-height: 1.15;
  color: #1a2e2a;
}
.desc { margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: #5a726d; }
.head-mark {
  flex-shrink: 0; width: 48px; height: 48px; border-radius: 16px;
  display: flex; align-items: center; justify-content: center;
  background: #e0f1ec; color: #14665b;
}
.head-mark svg { width: 28px; height: 28px; }

/* ===== 我的装备墙 ===== */
.mine-block {
  margin-bottom: 32px; padding: 20px;
  background: #fff; border: 1px solid #eceae4; border-radius: 16px;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.02);
}
.mine-head {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 16px;
  margin-bottom: 24px;
}
.mine-title { margin: 0; font-size: 18px; font-weight: 700; color: #1a2e2a; }
.mine-add {
  display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0;
  padding: 9px 14px; border: none; border-radius: 10px;
  background: #e5c84b; color: #1a2e2a; font-size: 14px; font-weight: 700;
  cursor: pointer; transition: background 0.2s ease-out, transform 0.15s ease-out;
}
.mine-add:hover { background: #d9ba3c; transform: translateY(-1px); }
.mine-add svg { width: 16px; height: 16px; }
.mine-add:focus-visible, .group-add:focus-visible, .btn-primary:focus-visible,
.btn-outline:focus-visible, .btn-ghost:focus-visible, .filter:focus-visible,
.group-action:focus-visible, .photo-add:focus-visible, .photo-remove:focus-visible,
.lib-card:focus-visible, .pick-close:focus-visible, .mine-card.add-tile:focus-visible {
  outline: 2px solid #14665b; outline-offset: 2px;
}
.mine-login, .mine-loading {
  display: flex; align-items: center; justify-content: center; gap: 16px;
  min-height: 120px; border: 1px dashed #d8e3df; border-radius: 16px;
  background: #f7faf8; color: #5a726d; font-size: 14px;
}
.btn-primary {
  padding: 9px 16px; border: none; border-radius: 9px;
  background: #14665b; color: #fff; font-size: 14px; font-weight: 600; cursor: pointer;
  transition: background 0.2s ease-out;
}
.btn-primary:hover:not(:disabled) { background: #11574d; }
.btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }
.btn-outline {
  padding: 9px 16px; border: 1px solid #14665b; border-radius: 9px;
  background: #fff; color: #14665b; font-size: 14px; font-weight: 600; cursor: pointer;
  transition: background 0.2s ease-out;
}
.btn-outline:hover { background: #eef6f3; }
.btn-ghost {
  padding: 9px 16px; border: 1px solid #dfe6e3; border-radius: 9px;
  background: #fff; color: #1a2e2a; font-size: 14px; font-weight: 600; cursor: pointer;
}
.btn-ghost:hover { background: #f4f8f6; }

.mine-groups { display: flex; flex-direction: column; gap: 24px; }
.group-head {
  display: flex; align-items: center; justify-content: space-between;
  margin-bottom: 12px;
}
.group-head h4 {
  display: flex; align-items: center; gap: 8px; margin: 0;
  font-size: 16px; font-weight: 700; color: #1a2e2a;
}
.group-dot { width: 8px; height: 8px; border-radius: 50%; background: #e5c84b; }
.group-count {
  padding: 1px 7px; border-radius: 999px; background: #eef6f3;
  color: #14665b; font-size: 12px; font-weight: 600;
}
.group-add {
  border: none; background: transparent; color: #14665b;
  font-size: 13px; font-weight: 600; cursor: pointer; padding: 4px 8px; border-radius: 6px;
}
.group-add:hover { background: #eef6f3; }

.mine-grid {
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px;
}
.mine-card {
  position: relative; min-width: 0; padding: 10px;
  border: 1px solid #eceae4; border-radius: 14px; background: #fff;
  box-shadow: 0 1px 4px rgba(20, 102, 91, 0.05);
  transition: transform 0.2s ease-out, box-shadow 0.2s ease-out;
}
.mine-card:hover { transform: translateY(-2px); box-shadow: 0 6px 18px rgba(20, 102, 91, 0.12); }
.mine-media {
  position: relative; width: 100%; aspect-ratio: 1 / 1; overflow: hidden;
  border-radius: 10px; background: #f5f7f5;
}
.mine-media :deep(img) { width: 100%; height: 100%; object-fit: cover; display: block; }
.source-badge {
  position: absolute; top: 6px; left: 6px; padding: 2px 6px; border-radius: 6px;
  font-size: 10px; font-weight: 600; line-height: 1.5;
}
.source-badge.library { background: rgba(20, 102, 91, 0.88); color: #fff; }
.source-badge.custom { background: rgba(229, 200, 75, 0.94); color: #1a2e2a; }
.mine-info { padding: 8px 2px 4px; }
.mine-name {
  font-size: 13px; font-weight: 600; color: #1a2e2a;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.mine-sub {
  margin-top: 2px; font-size: 11px; color: #5a726d;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.mine-actions {
  display: flex; gap: 4px; flex-wrap: wrap; border-top: 1px solid #f0f2f0; padding-top: 8px;
}
.group-action {
  flex: 1; min-width: 30px; padding: 4px 2px; border: 1px solid #e6ece9; border-radius: 6px;
  background: #fff; color: #14665b; font-size: 11px; cursor: pointer;
  transition: background 0.15s ease-out;
}
.group-action:hover:not(:disabled) { background: #eef6f3; }
.group-action.danger { color: #b33a2e; }
.group-action.danger:hover { background: #fdf1ef; }
.group-action:disabled { opacity: 0.35; cursor: not-allowed; }
.mine-card.add-tile {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px;
  min-height: 100%; border: 1px dashed #b8ccc5; background: #f8fbfa;
  color: #14665b; font-size: 13px; cursor: pointer;
}
.mine-card.add-tile:hover { background: #eef6f3; transform: none; }
.mine-card.add-tile svg { width: 24px; height: 24px; }

/* ===== 弹窗 ===== */
.pick-mask {
  position: fixed; inset: 0; z-index: 2100; padding: 16px;
  background: rgba(11, 40, 35, 0.48); backdrop-filter: blur(2px);
  display: flex; align-items: center; justify-content: center;
}
.pick-modal {
  width: 620px; max-width: 100%; max-height: min(86vh, 760px);
  display: flex; flex-direction: column;
  background: #fff; border-radius: 18px; overflow: hidden;
  box-shadow: 0 20px 60px rgba(11, 40, 35, 0.28);
}
.pick-head {
  display: flex; align-items: center; justify-content: space-between;
  padding: 18px 22px 12px;
}
.pick-head h3 { margin: 0; font-size: 17px; font-weight: 700; color: #1a2e2a; }
.pick-close {
  border: none; background: transparent; color: #9aa8a4; font-size: 22px; line-height: 1;
  cursor: pointer; padding: 2px 6px; border-radius: 6px;
}
.pick-close:hover { background: #f4f4f2; color: #1a2e2a; }
.pick-tabs {
  display: flex; gap: 8px; padding: 0 22px 12px; border-bottom: 1px solid #f0f2f0;
}
.pick-tabs button {
  padding: 7px 14px; border: 1px solid transparent; border-radius: 8px;
  background: transparent; color: #5a726d; font-size: 13px; font-weight: 600; cursor: pointer;
}
.pick-tabs button.active { background: #eef6f3; border-color: #d8e8e2; color: #14665b; }
.pick-body {
  flex: 1; min-height: 0; overflow-y: auto; padding: 18px 22px;
  display: flex; flex-direction: column; gap: 14px;
}
.field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.field > span { font-size: 12px; font-weight: 600; color: #5a726d; }
.field em { color: #b33a2e; font-style: normal; }
.field input, .field select, .field textarea {
  width: 100%; padding: 9px 11px; border: 1px solid #dfe6e3; border-radius: 9px;
  background: #fff; color: #1a2e2a; font-family: inherit; font-size: 13px;
  transition: border-color 0.18s ease-out, box-shadow 0.18s ease-out;
}
.field input:focus, .field select:focus, .field textarea:focus {
  outline: none; border-color: #14665b; box-shadow: 0 0 0 3px rgba(20, 102, 91, 0.1);
}
.field textarea { resize: vertical; }
.field-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.search-row { display: flex; gap: 8px; }
.search-row input { flex: 1; }
.lib-hint {
  padding: 28px 12px; text-align: center; color: #9aa8a4; font-size: 13px;
  background: #fafbfa; border-radius: 10px;
}
.lib-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
.lib-card {
  display: flex; flex-direction: column; gap: 4px; padding: 6px;
  border: 2px solid transparent; border-radius: 10px; background: #fafbfa;
  text-align: left; cursor: pointer; transition: border-color 0.18s ease-out, background 0.18s ease-out;
}
.lib-card:hover { background: #eef6f3; }
.lib-card.selected { border-color: #e5c84b; background: #fffdf5; }
.lib-media {
  width: 100%; aspect-ratio: 1 / 1; overflow: hidden; border-radius: 7px; background: #f0f3f1;
}
.lib-media :deep(img) { width: 100%; height: 100%; object-fit: cover; display: block; }
.lib-name {
  font-size: 12px; font-weight: 600; color: #1a2e2a;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.lib-sub { font-size: 11px; color: #5a726d; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.photo-grid { display: flex; flex-wrap: wrap; gap: 8px; }
.photo-thumb { position: relative; width: 72px; height: 72px; border-radius: 8px; overflow: hidden; }
.photo-thumb :deep(img) { width: 100%; height: 100%; object-fit: cover; display: block; }
.photo-remove {
  position: absolute; top: 2px; right: 2px; width: 18px; height: 18px; padding: 0;
  border: none; border-radius: 50%; background: rgba(0, 0, 0, 0.55); color: #fff;
  font-size: 13px; line-height: 18px; cursor: pointer;
}
.photo-add {
  width: 72px; height: 72px; display: flex; flex-direction: column; align-items: center;
  justify-content: center; gap: 2px; border: 1px dashed #b8ccc5; border-radius: 8px;
  background: #f8fbfa; color: #14665b; font-size: 10px; cursor: pointer;
}
.photo-add svg { width: 18px; height: 18px; }
.photo-add:hover { background: #eef6f3; }
.pick-foot {
  display: flex; justify-content: flex-end; gap: 10px;
  padding: 14px 22px 18px; border-top: 1px solid #f0f2f0;
}

.media-empty {
  width: 100%; height: 100%; display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: 4px;
  color: #9aa8a4; font-size: 11px;
}
.media-empty svg { width: 24px; height: 24px; opacity: 0.6; }

/* ===== 公共装备墙 ===== */
.filters { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 20px; }
.filter {
  padding: 8px 16px; border: 1px solid #f4f4f5; border-radius: 12px;
  background: #fff; color: #5a726d; font-family: inherit; font-size: 14px; font-weight: 500;
  cursor: pointer; transition: all 0.2s ease-out;
}
.filter:hover { border-color: #14665b; color: #14665b; }
.filter.active { background: #14665b; border-color: #14665b; color: #fff; }
.filter:focus-visible { outline: 2px solid #14665b; outline-offset: 2px; }

.bento-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  grid-auto-rows: 150px;
  gap: 12px;
}
.span-2x1 { grid-column: span 2; }
.span-2x2 { grid-column: span 2; grid-row: span 2; }

.bento-card {
  position: relative; display: flex; flex-direction: column;
  min-width: 0; overflow: hidden;
  padding: 16px; border: 1px solid #eceae4; border-radius: 16px;
  background: #fff; box-shadow: 0 2px 8px rgba(20, 102, 91, 0.06);
  transition: transform 300ms ease-out, box-shadow 300ms ease-out;
}
.bento-card:hover {
  transform: translateY(-4px) scale(1.01);
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.08);
}
.bento-card:focus-within { outline: 2px solid #14665b; outline-offset: 2px; }
.span-2x2 { padding: 20px; }

.card-media {
  flex: 1; min-height: 0; margin: -6px -6px 10px; border-radius: 12px;
  overflow: hidden; background: #fafafa;
}
.card-media :deep(img) { width: 100%; height: 100%; object-fit: cover; display: block; }
.card-body { flex-shrink: 0; }
.card-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.tag {
  padding: 2px 8px; border-radius: 8px; background: #e0f1ec; color: #14665b;
  font-size: 12px; font-weight: 600; letter-spacing: 0.02em;
}
.price { font-size: 12px; font-weight: 700; color: #8a6d1a; white-space: nowrap; }
.card-title {
  margin: 6px 0 0; font-size: 14px; font-weight: 600; line-height: 1.25; color: #1a2e2a;
}
.span-2x2 .card-title { font-size: 20px; }
.card-sub { margin: 3px 0 0; font-size: 12px; color: #14665b; }
.card-desc {
  margin: 6px 0 0; font-size: 12px; line-height: 1.5; color: #5a726d;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
  white-space: pre-wrap;
}
.card-action {
  display: inline-flex; align-items: center; gap: 4px; margin-top: 10px;
  color: #14665b; font-size: 14px; font-weight: 500; text-decoration: none;
}
.card-action:hover { text-decoration: underline; }
.card-action:focus-visible { outline: 2px solid #14665b; outline-offset: 2px; border-radius: 4px; }

/* 锚点卡：整屏最多一张，墨绿→青绿渐变替代蓝紫，保持品牌色 */
.bento-card.anchor {
  border-color: transparent;
  background: linear-gradient(135deg, #14665b 0%, #0e4a43 100%);
  color: #fff;
  box-shadow: 0 2px 10px rgba(20, 102, 91, 0.12);
}
.bento-card.anchor:hover { box-shadow: 0 12px 40px rgba(20, 102, 91, 0.3); }
.bento-card.anchor .tag { background: rgba(255, 255, 255, 0.2); color: #fff; }
.bento-card.anchor .price { color: #e5c84b; }
.bento-card.anchor .card-title { color: #fff; }
.bento-card.anchor .card-sub { color: rgba(255, 255, 255, 0.85); }
.bento-card.anchor .card-desc { color: rgba(255, 255, 255, 0.8); -webkit-line-clamp: 3; }
.bento-card.anchor .card-action { color: #e5c84b; }
.bento-card.anchor .card-media { background: rgba(255, 255, 255, 0.12); }
.bento-card.anchor .media-empty { color: rgba(255, 255, 255, 0.7); }

/* 骨架屏 */
.skeleton { gap: 10px; justify-content: flex-end; }
.sk-line {
  height: 14px; border-radius: 8px;
  background: linear-gradient(90deg, #f4f4f5 25%, #ececee 50%, #f4f4f5 75%);
  background-size: 200% 100%; animation: shimmer 1.4s infinite linear;
}
.sk-lg { width: 60%; height: 20px; }
.sk-sm { width: 40%; }
@keyframes shimmer { to { background-position: -200% 0; } }

/* 小屏 2 列、窄屏 1 列：尺寸降级，顺序不变；版块内边距由全局 .section 统一控制 */
@media (max-width: 640px) {
  .bento-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: auto; }
  .bento-card, .span-2x1, .span-2x2 { grid-column: span 1; grid-row: span 1; min-height: 220px; }
  .span-2x2 { padding: 16px; }
  .span-2x2 .card-title { font-size: 18px; }
  .head-mark { display: none; }
  .mine-block { padding: 16px; border-radius: 14px; }
  .mine-head { flex-direction: column; }
  .mine-title { font-size: 17px; }
  .mine-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .mine-card { padding: 8px; }
  .field-row { grid-template-columns: 1fr; }
  .lib-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pick-head, .pick-body, .pick-foot { padding-left: 16px; padding-right: 16px; }
}
@media (max-width: 420px) {
  .bento-grid { grid-template-columns: 1fr; }
  .span-2x1, .span-2x2 { grid-column: span 1; }
  .display { font-size: 20px; }
}
@media (prefers-reduced-motion: reduce) {
  .bento-card, .filter, .mine-card, .mine-add, .btn-primary { transition: none; }
  .bento-card:hover, .mine-card:hover, .mine-add:hover { transform: none; }
  .sk-line { animation: none; }
}
</style>
