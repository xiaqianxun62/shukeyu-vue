<!-- 球友装备墙 · 公共便当盒 + 我的装备卡：头图与四件装备并列，空槽加号引导，选图回填 -->
<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  listGearItems,
  listGearItemsPage,
  GEAR_CATEGORY_ORDER,
  type GearCategoryCount,
  type GearItem,
} from '../api/gear'
import {
  listUserGear,
  createUserGear,
  updateUserGear,
  deleteUserGear,
  listUserGearPhotos,
  uploadUserGearPhoto,
  deleteUserGearPhoto,
  type UserGearItem,
  type UserGearPayload,
  type UserGearPhoto,
} from '../api/userGear'
import { useAuth } from '../composables/useAuth'
import { useFeedback } from '../composables/useFeedback'
import FeedbackHost from './ui/FeedbackHost.vue'
import SmartImage from './SmartImage.vue'

const emit = defineEmits<{ login: [] }>()
const { isLoggedIn } = useAuth()
const fb = useFeedback()

/* ================= 公共装备墙 ================= */
/** 一页 12 件：4 列 × 3 行，翻页后一屏就能看完 */
const PAGE_SIZE = 12

const items = ref<GearItem[]>([])
const loading = ref(true)
const pageLoading = ref(false)
const failed = ref(false)
const page = ref(1)
const pages = ref(0)
const total = ref(0)
const categoryCounts = ref<GearCategoryCount[]>([])

const CATEGORY_ORDER = GEAR_CATEGORY_ORDER
const activeCategory = ref('全部')
/** 分类标签由后端统计下发：分页后前端只看得到当前页，推导不出总共有哪些分类 */
const categories = computed(() => {
  const list = categoryCounts.value.map((c) => c.category).sort((a, b) => {
    const ia = CATEGORY_ORDER.indexOf(a)
    const ib = CATEGORY_ORDER.indexOf(b)
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib)
  })
  return ['全部', ...list]
})

const tiles = computed(() => {
  const list = items.value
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

/** 拉当前页；分类筛选与翻页都走这个入口，一次请求带回条目 + 总数 + 分类标签 */
async function loadPage(): Promise<void> {
  pageLoading.value = true
  try {
    const res = await listGearItemsPage({
      page: page.value,
      pageSize: PAGE_SIZE,
      category: activeCategory.value === '全部' ? '' : activeCategory.value,
    })
    items.value = res.items
    total.value = res.total
    pages.value = res.pages
    page.value = res.page
    categoryCounts.value = res.categories ?? []
    failed.value = false
  } catch {
    failed.value = true
    items.value = []
    pages.value = 0
    total.value = 0
  } finally {
    loading.value = false
    pageLoading.value = false
  }
}

/** 切分类回到第 1 页，否则会停在旧页码上看到空列表 */
function selectCategory(category: string): void {
  if (activeCategory.value === category) return
  activeCategory.value = category
  page.value = 1
  void loadPage()
}

function goPage(target: number): void {
  if (target < 1 || target > pages.value || target === page.value) return
  page.value = target
  void loadPage()
  // 翻页后回到区块顶部：先看卡片，再决定要不要继续翻
  document.getElementById('gear-showcase')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

/* ================= 我的装备卡 ================= */
const HEADER_SLOT = '头图'
const SLOT_CATEGORIES = ['球拍', '球包', '球鞋', '球线'] as const
type SlotKey = typeof HEADER_SLOT | (typeof SLOT_CATEGORIES)[number]
const ALL_SLOTS: SlotKey[] = [HEADER_SLOT, ...SLOT_CATEGORIES]

const myItems = ref<UserGearItem[]>([])
const myLoading = ref(false)

function slotItem(cat: SlotKey): UserGearItem | null {
  return myItems.value.find((i) => i.category === cat) || null
}
function photoOf(item: UserGearItem | null): string {
  return item ? photos(item)[0] || '' : ''
}
const filledCount = computed(() => ALL_SLOTS.filter((c) => !!photoOf(slotItem(c))).length)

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

/* ---------- 选图弹层：我的实拍图 / 装备库，两列缩略图 ---------- */
const pickerOpen = ref(false)
const pickTarget = ref<SlotKey>('球拍')
const pickerTab = ref<'mine' | 'library'>('mine')
const minePhotos = ref<UserGearPhoto[]>([])
const mineLoading = ref(false)
const libraryItems = ref<GearItem[]>([])
const libraryLoading = ref(false)
const keyword = ref('')
/** 装备库选图的类型筛选，'' = 全部；打开时默认选中当前槽位的类型（球拍槽 → 球拍） */
const pickCategory = ref('')
const selectedPhotoUrl = ref('')
const selectedGearId = ref<number | null>(null)
const uploading = ref(false)
const saving = ref(false)
const galleryInput = ref<HTMLInputElement | null>(null)

const libraryWithPhotos = computed(() => libraryItems.value.filter((g) => photos(g).length > 0))
/** 筛选项：优先用装备墙已经拿到的分类统计，没拿到时退回推荐顺序 */
const pickerCategories = computed(() => {
  const real = categoryCounts.value.map((c) => c.category)
  const list = real.length ? real : GEAR_CATEGORY_ORDER
  return ['全部', ...list]
})
const hasSelection = computed(() =>
  pickerTab.value === 'mine' ? !!selectedPhotoUrl.value : selectedGearId.value !== null,
)

function openPicker(cat: SlotKey): void {
  pickTarget.value = cat
  pickerOpen.value = true
  selectedPhotoUrl.value = ''
  selectedGearId.value = null
  keyword.value = ''
  // 给「球拍」选图就默认只看球拍，省得在 745 件里翻；头图不限类型
  pickCategory.value = cat === HEADER_SLOT ? '' : cat
  pickerTab.value = 'mine'
  void loadMinePhotos()
  void searchLibrary()
}

function closePicker(): void {
  pickerOpen.value = false
}

async function loadMinePhotos(): Promise<void> {
  mineLoading.value = true
  try {
    minePhotos.value = await listUserGearPhotos()
  } catch (e) {
    fb.toast.error(e instanceof Error ? e.message : '实拍图库加载失败')
    minePhotos.value = []
  } finally {
    mineLoading.value = false
  }
}

async function searchLibrary(): Promise<void> {
  libraryLoading.value = true
  try {
    libraryItems.value = await listGearItems(keyword.value, pickCategory.value)
    selectedGearId.value = null
  } catch (e) {
    fb.toast.error(e instanceof Error ? e.message : '装备库加载失败')
    libraryItems.value = []
  } finally {
    libraryLoading.value = false
  }
}

function selectPickCategory(category: string): void {
  const next = category === '全部' ? '' : category
  if (pickCategory.value === next) return
  pickCategory.value = next
  void searchLibrary()
}

function triggerGalleryUpload(): void {
  galleryInput.value?.click()
}

async function handleGalleryUpload(e: Event): Promise<void> {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  uploading.value = true
  try {
    const created = await uploadUserGearPhoto(file)
    await loadMinePhotos()
    selectedPhotoUrl.value = created.url
    fb.toast.success('实拍图已上传到图库')
  } catch (err) {
    fb.toast.error(err instanceof Error ? err.message : '上传失败')
  } finally {
    uploading.value = false
    input.value = ''
  }
}

async function removeGalleryPhoto(photo: UserGearPhoto): Promise<void> {
  const ok = await fb.confirm({
    title: '删除实拍图',
    message: '确定从图库中删除这张图片吗？已回填到槽位的图片不受影响。',
    confirmText: '删除',
    danger: true,
  })
  if (!ok) return
  try {
    await deleteUserGearPhoto(photo.id)
    if (selectedPhotoUrl.value === photo.url) selectedPhotoUrl.value = ''
    await loadMinePhotos()
    fb.toast.success('已删除')
  } catch (e) {
    fb.toast.error(e instanceof Error ? e.message : '删除失败')
  }
}

async function confirmPick(): Promise<void> {
  let payload: UserGearPayload | null = null
  if (pickerTab.value === 'mine') {
    if (!selectedPhotoUrl.value) {
      fb.toast.error('请先选择一张实拍图')
      return
    }
    payload = {
      category: pickTarget.value,
      name: pickTarget.value === HEADER_SLOT ? '我的头图' : `${pickTarget.value}实拍`,
      photos: selectedPhotoUrl.value,
      source: 'custom',
    }
  } else {
    const gear = libraryItems.value.find((g) => g.id === selectedGearId.value)
    if (!gear) {
      fb.toast.error('请先选择一件装备')
      return
    }
    payload = {
      category: pickTarget.value,
      name: gear.name,
      brand: gear.brand || '',
      model: gear.model || '',
      description: gear.description || '',
      price: gear.price || '',
      link: gear.link || '',
      photos: gear.photos || '',
      source: 'library',
      sourceGearId: gear.id,
    }
  }

  saving.value = true
  try {
    const existing = slotItem(pickTarget.value)
    if (existing) {
      await updateUserGear(existing.id, { ...payload, name: payload.name || existing.name })
    } else {
      await createUserGear(payload)
    }
    await loadMy()
    closePicker()
    fb.toast.success(`已回填到「${pickTarget.value}」`)
  } catch (e) {
    fb.toast.error(e instanceof Error ? e.message : '回填失败')
  } finally {
    saving.value = false
  }
}

async function clearSlot(cat: SlotKey): Promise<void> {
  const item = slotItem(cat)
  if (!item) return
  const ok = await fb.confirm({
    title: '清空槽位',
    message: `确定清空「${cat}」的图片吗？`,
    confirmText: '清空',
    danger: true,
  })
  if (!ok) return
  try {
    await deleteUserGear(item.id)
    await loadMy()
    fb.toast.success('槽位已清空')
  } catch (e) {
    fb.toast.error(e instanceof Error ? e.message : '清空失败')
  }
}

onMounted(async () => {
  void loadMy()
  await loadPage()
})
</script>

<template>
  <section id="gear-showcase" class="section section-alt">
    <div class="container">
      <header class="bento-head">
        <div>
          <p class="eyebrow">BADMINTON GEAR</p>
          <h2 class="display">球友装备墙</h2>
          <p class="desc">球拍、球鞋、球线、手胶、球包——大家的选择都在这里</p>
        </div>
        <div class="head-mark" aria-hidden="true">
          <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="24" cy="24" r="19" /><path d="M24 5v38M5 24h38M9.5 9.5l29 29M38.5 9.5l-29 29" />
          </svg>
        </div>
      </header>

      <!-- 我的装备卡：头图 + 四件装备并列，空槽用图标加号引导点击 -->
      <div class="mine-block">
        <div class="mine-head">
          <div>
            <p class="eyebrow">MY GEAR</p>
            <h3 class="mine-title">我的装备卡</h3>
            <p class="desc">头图与四件装备并列，空槽用图标加号引导点击</p>
          </div>
          <span class="mine-count">已上图 {{ filledCount }}/{{ ALL_SLOTS.length }}</span>
        </div>

        <div v-if="!isLoggedIn" class="mine-login">
          <p>登录后即可维护你的头图和装备卡片</p>
          <button type="button" class="btn-primary" @click="emit('login')">登录 / 注册</button>
        </div>

        <div v-else-if="myLoading" class="mine-loading">装备卡加载中…</div>

        <article v-else class="gear-card">
          <button
            type="button"
            class="card-cover"
            :class="{ filled: !!photoOf(slotItem('头图')) }"
            @click="openPicker('头图')"
          >
            <SmartImage v-if="photoOf(slotItem('头图'))" :src="photoOf(slotItem('头图'))" alt="我的头图" />
            <span v-else class="cover-empty">
              <span class="cover-empty-title">个人个性化</span>
              <span class="cover-plus">+</span>
            </span>
            <span v-if="photoOf(slotItem('头图'))" class="cover-title">个人个性化</span>
            <span v-if="photoOf(slotItem('头图'))" class="cover-edit">更换头图</span>
          </button>

          <div class="gear-body">
            <div class="slots-head">
              <span class="slots-title">我的装备</span>
              <span class="slots-sub">已上图 {{ filledCount }}/{{ ALL_SLOTS.length }}</span>
            </div>
            <div class="slots-grid">
              <div
                v-for="cat in SLOT_CATEGORIES"
                :key="cat"
                class="slot"
                :class="{ racket: cat === '球拍', bag: cat === '球包', shoes: cat === '球鞋', string: cat === '球线' }"
              >
                <button
                  type="button"
                  class="slot-media"
                  :class="{ filled: !!photoOf(slotItem(cat)) }"
                  @click="openPicker(cat)"
                >
                  <SmartImage v-if="photoOf(slotItem(cat))" :src="photoOf(slotItem(cat))" :alt="cat" />
                  <span v-else class="slot-empty">
                    <svg v-if="cat === '球拍'" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                      <ellipse cx="18" cy="11" rx="8" ry="9" /><path d="M14 18 6 28M8 26l-2 3M4 24l3 3" />
                    </svg>
                    <svg v-else-if="cat === '球包'" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                      <rect x="5" y="10" width="22" height="17" rx="4" /><path d="M11 10V7a3 3 0 0 1 3-3h4a3 3 0 0 1 3 3v3M5 17h22" />
                    </svg>
                    <svg v-else-if="cat === '球鞋'" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M3 21c0-3 2-5 5-6l4-6 5 2 2 5 6 3c2 1 3 2 3 4v2H3v-4Z" /><path d="M3 25h26M11 14l5 3M16 12l4 3M20 20h5" />
                    </svg>
                    <svg v-else viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                      <circle cx="9" cy="9" r="4" /><circle cx="23" cy="23" r="4" /><path d="M12 12 20 20M7 14c0 6 5 11 11 11" />
                    </svg>
                    <span class="slot-plus">+</span>
                  </span>
                  <span class="slot-name">{{ cat }}</span>
                </button>
                <button v-if="photoOf(slotItem(cat))" type="button" class="slot-clear" title="清空槽位" @click="clearSlot(cat)">×</button>
              </div>
            </div>
          </div>
        </article>
      </div>

      <!-- 分类筛选（公共装备库） -->
      <div v-if="!loading && categories.length > 1" class="filters" role="tablist" aria-label="装备分类">
        <button
          v-for="c in categories"
          :key="c"
          type="button"
          role="tab"
          class="filter"
          :class="{ active: activeCategory === c }"
          :aria-selected="activeCategory === c"
          @click="selectCategory(c)"
        >{{ c }}</button>
      </div>

      <div v-if="loading" class="bento-grid" aria-label="装备加载中">
        <div v-for="n in 6" :key="n" class="bento-card skeleton" :class="n === 1 ? 'span-2x2' : ''">
          <div class="sk-line sk-lg"></div><div class="sk-line sk-sm"></div>
        </div>
      </div>

      <div
        v-else-if="!failed && items.length"
        class="bento-grid"
        :class="{ 'is-page-loading': pageLoading }"
        :aria-busy="pageLoading"
      >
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
            >了解更多 <span aria-hidden="true">↗</span>            </a>
          </div>
        </article>
      </div>

      <p v-else-if="!failed" class="wall-empty">这个分类还没有装备</p>

      <!-- 分页：一页 12 件，页码与总数都由后端分页结果给出 -->
      <nav v-if="pages > 1" class="pager" aria-label="装备分页">
        <button
          type="button"
          class="pager-btn"
          :disabled="page <= 1 || pageLoading"
          @click="goPage(page - 1)"
        >上一页</button>
        <span class="pager-info">第 {{ page }} / {{ pages }} 页 · 共 {{ total }} 件</span>
        <button
          type="button"
          class="pager-btn"
          :disabled="page >= pages || pageLoading"
          @click="goPage(page + 1)"
        >下一页</button>
      </nav>
    </div>

    <!-- 选图弹层：两列缩略图，选中带对勾，确认回填对应格子 -->
    <Teleport to="body">
      <div v-if="pickerOpen" class="pick-mask" @click.self="closePicker">
        <div class="pick-sheet" role="dialog" aria-modal="true" :aria-label="`为${pickTarget}选图`">
          <div class="sheet-head">
            <h3>为「{{ pickTarget }}」选图</h3>
            <button type="button" class="pick-close" aria-label="关闭" @click="closePicker">×</button>
          </div>
          <div class="sheet-tabs" role="tablist">
            <button type="button" role="tab" :class="{ active: pickerTab === 'mine' }" @click="pickerTab = 'mine'">我的实拍图</button>
            <button type="button" role="tab" :class="{ active: pickerTab === 'library' }" @click="pickerTab = 'library'">装备库</button>
          </div>

          <div class="sheet-body">
            <div v-if="pickerTab === 'mine'" class="thumb-grid">
              <button type="button" class="thumb upload-thumb" @click="triggerGalleryUpload">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg>
                <span>{{ uploading ? '上传中…' : '上传实拍图' }}</span>
              </button>
              <div
                v-for="p in minePhotos"
                :key="p.id"
                class="thumb"
                :class="{ selected: selectedPhotoUrl === p.url }"
                role="button"
                tabindex="0"
                @click="selectedPhotoUrl = p.url"
                @keydown.enter.prevent="selectedPhotoUrl = p.url"
              >
                <SmartImage :src="p.url" :alt="`实拍图 ${p.id}`" />
                <span v-if="selectedPhotoUrl === p.url" class="thumb-check" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 4.5 4.5L19 7" /></svg>
                </span>
                <button type="button" class="thumb-del" aria-label="删除图片" @click.stop="removeGalleryPhoto(p)">×</button>
              </div>
              <div v-if="!mineLoading && !minePhotos.length" class="sheet-hint">还没有实拍图，先上传一张吧</div>
              <input ref="galleryInput" type="file" accept="image/*" hidden @change="handleGalleryUpload" />
            </div>

            <template v-else>
              <div class="search-row">
                <input v-model="keyword" type="search" placeholder="搜索装备名称 / 品牌 / 型号" @keyup.enter="searchLibrary" />
                <button type="button" class="btn-outline" @click="searchLibrary">搜索</button>
              </div>
              <div class="pick-filters" role="tablist" aria-label="装备类型">
                <button
                  v-for="c in pickerCategories"
                  :key="c"
                  type="button"
                  role="tab"
                  class="pick-filter"
                  :class="{ active: (c === '全部' ? '' : c) === pickCategory }"
                  :aria-selected="(c === '全部' ? '' : c) === pickCategory"
                  @click="selectPickCategory(c)"
                >{{ c }}</button>
              </div>
              <div class="thumb-grid">
                <button
                  v-for="g in libraryWithPhotos"
                  :key="g.id"
                  type="button"
                  class="thumb"
                  :class="{ selected: selectedGearId === g.id }"
                  @click="selectedGearId = g.id"
                >
                  <SmartImage :src="photos(g)[0]" :alt="g.name" />
                  <span class="thumb-name">{{ g.name }}</span>
                  <span v-if="selectedGearId === g.id" class="thumb-check" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 4.5 4.5L19 7" /></svg>
                  </span>
                </button>
                <div v-if="!libraryLoading && !libraryWithPhotos.length" class="sheet-hint">
                  {{ pickCategory ? `没有找到带图片的「${pickCategory}」，换个类型试试` : '没有找到带图片的装备' }}
                </div>
              </div>
            </template>
          </div>

          <div class="sheet-foot">
            <button type="button" class="btn-ghost" @click="closePicker">取消</button>
            <button type="button" class="btn-primary" :disabled="!hasSelection || saving" @click="confirmPick">
              {{ saving ? '回填中…' : '确认回填' }}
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

/* ===== 我的装备卡 ===== */
.mine-block {
  margin-bottom: 32px; padding: 20px;
  background: #fff; border: 1px solid #eceae4; border-radius: 16px;
  box-shadow: 0 2px 10px rgba(20, 102, 91, 0.05);
}
.mine-head {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 12px;
  margin-bottom: 18px;
}
.mine-title { margin: 0; font-size: 18px; font-weight: 700; color: #1a2e2a; }
.mine-count {
  flex-shrink: 0; padding: 4px 10px; border-radius: 999px;
  background: #fff8dd; color: #8a6d1a; font-size: 12px; font-weight: 700;
}
.mine-login, .mine-loading {
  display: flex; align-items: center; justify-content: center; gap: 16px;
  min-height: 120px; border: 1px dashed #d8e3df; border-radius: 12px;
  background: #f7faf8; color: #5a726d; font-size: 14px;
}
.mine-login p { margin: 0; }

.btn-primary {
  padding: 9px 16px; border: none; border-radius: 9px;
  background: #14665b; color: #fff; font-size: 14px; font-weight: 600; cursor: pointer;
  transition: background 0.2s ease-out;
}
.btn-primary:hover:not(:disabled) { background: #11574d; }
.btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }
.btn-outline {
  padding: 9px 14px; border: 1px solid #14665b; border-radius: 9px;
  background: #fff; color: #14665b; font-size: 13px; font-weight: 600; cursor: pointer;
  white-space: nowrap;
}
.btn-outline:hover { background: #eef6f3; }
.btn-ghost {
  padding: 9px 16px; border: 1px solid #dfe6e3; border-radius: 9px;
  background: #fff; color: #1a2e2a; font-size: 14px; font-weight: 600; cursor: pointer;
}
.btn-ghost:hover { background: #f4f8f6; }

/* 卡片宽高自适应容器，内部按线框比例锁死：标题栏 + 3 列 × 2 行便当盒 */
.gear-card {
  width: 100%;
  overflow: hidden; border: 1px solid #dfe9e5; border-radius: 14px; background: #fff;
}
.card-cover {
  position: relative; display: block; width: 100%; aspect-ratio: 6.5 / 1; flex-shrink: 0;
  padding: 0; border: 1px solid #dfe9e5; border-bottom: none;
  overflow: hidden; background: #f4f7f5; cursor: pointer;
}
.card-cover :deep(img) { width: 100%; height: 100%; object-fit: cover; display: block; }
.cover-empty {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  color: #1a2e2a; font-size: 14px; font-weight: 600;
}
.cover-empty-title { line-height: 1; }
.cover-plus {
  position: absolute; right: 12px; top: 50%; transform: translateY(-50%);
  width: 20px; height: 20px; display: flex; align-items: center; justify-content: center;
  border-radius: 50%; background: #e5c84b; color: #1a2e2a;
  font-size: 15px; line-height: 1; font-weight: 700;
}
.cover-title {
  position: absolute; left: 14px; bottom: 12px;
  color: #fff; font-size: 16px; font-weight: 700;
  text-shadow: 0 1px 6px rgba(11, 40, 35, 0.6);
}
.cover-edit {
  position: absolute; right: 10px; bottom: 10px; padding: 4px 10px;
  border-radius: 999px; background: rgba(11, 40, 35, 0.6); color: #fff; font-size: 11px;
}
.card-cover:focus-visible, .slot-media:focus-visible, .thumb:focus-visible,
.btn-primary:focus-visible, .btn-outline:focus-visible, .btn-ghost:focus-visible,
.filter:focus-visible, .slot-clear:focus-visible, .thumb-del:focus-visible,
.pick-close:focus-visible {
  outline: 2px solid #14665b; outline-offset: 2px;
}

.gear-body { padding: 14px; }
.slots-head {
  display: flex; align-items: center; justify-content: space-between;
  margin-bottom: 12px;
}
.slots-title { font-size: 14px; font-weight: 700; color: #1a2e2a; }
.slots-sub { font-size: 12px; color: #5a726d; }
/* 便当盒：球拍竖跨两行，球包横占右上，球鞋/球线并排右下 */
.slots-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  grid-template-rows: repeat(2, minmax(0, 1fr));
  aspect-ratio: 3 / 2;
  gap: 6px;
}
.slot.racket { grid-column: 1; grid-row: 1 / 3; }
.slot.bag { grid-column: 2 / 4; grid-row: 1; }
.slot.shoes { grid-column: 2; grid-row: 2; }
.slot.string { grid-column: 3; grid-row: 2; }
.slot { position: relative; min-width: 0; min-height: 0; }
.slot-media {
  position: relative; display: block; width: 100%; height: 100%; padding: 0;
  border: 1px solid #dfe9e5; border-radius: 10px; overflow: hidden;
  background: #f8fbfa; cursor: pointer;
}
.slot-media :deep(img) { width: 100%; height: 100%; object-fit: cover; display: block; }
.slot-media:hover { border-color: #14665b; }
.slot-empty {
  position: relative; width: 100%; height: 100%;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  color: #14665b;
}
.slot-empty > svg { width: 24px; height: 24px; opacity: 0.75; }
.slot-plus {
  position: absolute; top: 5px; right: 5px; width: 17px; height: 17px;
  display: flex; align-items: center; justify-content: center;
  border-radius: 50%; background: #e5c84b; color: #1a2e2a;
  font-size: 13px; line-height: 1; font-weight: 700;
}
.slot-name {
  position: absolute; left: 0; right: 0; bottom: 0; padding: 5px 8px;
  color: #1a2e2a; font-size: 11px; font-weight: 600; text-align: left;
}
.slot-media.filled .slot-name {
  color: #fff; background: linear-gradient(transparent, rgba(11, 40, 35, 0.7));
}
.slot-clear {
  position: absolute; top: -6px; right: -6px; width: 20px; height: 20px; padding: 0;
  border: none; border-radius: 50%; background: rgba(11, 40, 35, 0.72); color: #fff;
  font-size: 14px; line-height: 20px; cursor: pointer;
}

/* ===== 选图弹层 ===== */
.pick-mask {
  position: fixed; inset: 0; z-index: 2100; padding: 16px;
  background: rgba(11, 40, 35, 0.48); backdrop-filter: blur(2px);
  display: flex; align-items: center; justify-content: center;
}
.pick-sheet {
  width: 560px; max-width: 100%; max-height: min(82vh, 680px);
  display: flex; flex-direction: column;
  background: #fff; border-radius: 18px; overflow: hidden;
  box-shadow: 0 20px 60px rgba(11, 40, 35, 0.28);
}
.sheet-head {
  display: flex; align-items: center; justify-content: space-between;
  padding: 16px 20px 12px;
}
.sheet-head h3 { margin: 0; font-size: 16px; font-weight: 700; color: #1a2e2a; }
.pick-close {
  border: none; background: transparent; color: #9aa8a4; font-size: 22px; line-height: 1;
  cursor: pointer; padding: 2px 6px; border-radius: 6px;
}
.pick-close:hover { background: #f4f4f2; color: #1a2e2a; }
.sheet-tabs {
  display: flex; gap: 8px; padding: 0 20px 12px; border-bottom: 1px solid #f0f2f0;
}
.sheet-tabs button {
  padding: 7px 14px; border: 1px solid transparent; border-radius: 8px;
  background: transparent; color: #5a726d; font-size: 13px; font-weight: 600; cursor: pointer;
}
.sheet-tabs button.active { background: #eef6f3; border-color: #d8e8e2; color: #14665b; }
.sheet-body {
  flex: 1; min-height: 0; overflow-y: auto; padding: 16px 20px;
}
.search-row { display: flex; gap: 8px; margin-bottom: 12px; }
.search-row input {
  flex: 1; min-width: 0; padding: 9px 11px; border: 1px solid #dfe6e3; border-radius: 9px;
  background: #fff; color: #1a2e2a; font-family: inherit; font-size: 13px;
}
.search-row input:focus { outline: none; border-color: #14665b; box-shadow: 0 0 0 3px rgba(20, 102, 91, 0.1); }
.pick-filters { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 12px; }
.pick-filter {
  padding: 5px 12px; border: 1px solid #eceae4; border-radius: 8px;
  background: #fff; color: #5a726d; font-family: inherit; font-size: 12px; font-weight: 600;
  cursor: pointer; transition: all 0.2s ease-out;
}
.pick-filter:hover { border-color: #14665b; color: #14665b; }
.pick-filter.active { background: #14665b; border-color: #14665b; color: #fff; }
.thumb-grid {
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px;
}
.thumb {
  position: relative; padding: 0; border: 2px solid transparent; border-radius: 10px;
  overflow: hidden; background: #f5f7f5; cursor: pointer; aspect-ratio: 4 / 3;
}
.thumb :deep(img) { width: 100%; height: 100%; object-fit: cover; display: block; }
.thumb:hover { border-color: #b8ccc5; }
.thumb.selected { border-color: #e5c84b; }
.thumb-check {
  position: absolute; top: 6px; right: 6px; width: 22px; height: 22px;
  display: flex; align-items: center; justify-content: center;
  border-radius: 50%; background: #14665b; color: #fff;
}
.thumb-check svg { width: 14px; height: 14px; }
.thumb-del {
  position: absolute; bottom: 6px; right: 6px; width: 20px; height: 20px;
  display: flex; align-items: center; justify-content: center;
  border-radius: 50%; background: rgba(0, 0, 0, 0.55); color: #fff; font-size: 14px;
}
.thumb-name {
  position: absolute; left: 0; right: 0; bottom: 0; padding: 4px 8px;
  background: linear-gradient(transparent, rgba(11, 40, 35, 0.65));
  color: #fff; font-size: 11px; text-align: left;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.upload-thumb {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px;
  border: 1px dashed #b8ccc5; background: #f8fbfa; color: #14665b; font-size: 12px;
}
.upload-thumb:hover { background: #eef6f3; border-color: #14665b; }
.upload-thumb svg { width: 22px; height: 22px; }
.sheet-hint {
  grid-column: 1 / -1; padding: 24px 12px; text-align: center;
  color: #9aa8a4; font-size: 13px; background: #fafbfa; border-radius: 10px;
}
.sheet-foot {
  display: flex; justify-content: flex-end; gap: 10px;
  padding: 14px 20px 18px; border-top: 1px solid #f0f2f0;
}

.media-empty {
  width: 100%; height: 100%; display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: 4px;
  color: #9aa8a4; font-size: 11px;
}
.media-empty svg { width: 24px; height: 24px; opacity: 0.6; }
.card-media .media-empty { border-radius: 8px; background: rgba(255, 255, 255, 0.55); }

/* ===== 公共装备墙（便当盒） ===== */
.filters { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 20px; }
.filter {
  padding: 8px 16px; border: 1px solid #eceae4; border-radius: 10px;
  background: #fff; color: #5a726d; font-family: inherit; font-size: 14px; font-weight: 500;
  cursor: pointer; transition: all 0.2s ease-out;
}
.filter:hover { border-color: #14665b; color: #14665b; }
.filter.active { background: #14665b; border-color: #14665b; color: #fff; }

.bento-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  grid-auto-rows: 260px;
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
  box-shadow: 0 8px 30px rgba(20, 102, 91, 0.12);
}
.bento-card:focus-within { outline: 2px solid #14665b; outline-offset: 2px; }
.span-2x2 { padding: 20px; }
/* 图片统一 1x1：按较短边居中裁切，不拉伸、不留白 */
.card-media {
  flex: none; width: calc(100% + 12px); aspect-ratio: 1 / 1;
  margin: -6px -6px 10px; border-radius: 12px; overflow: hidden;
  background: #eef3f0;
}
.card-media :deep(img) {
  width: 100%; height: 100%; object-fit: cover; object-position: center; display: block;
}
.card-body { flex-shrink: 0; }
.card-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.tag {
  padding: 2px 8px; border-radius: 8px; background: #e0f1ec; color: #14665b;
  font-size: 12px; font-weight: 600; letter-spacing: 0.02em;
}
.price {
  padding: 2px 8px; border-radius: 8px; background: #fff8dd;
  font-size: 12px; font-weight: 700; color: #8a6d1a; white-space: nowrap;
}
.card-title {
  margin: 8px 0 0; font-size: 14px; font-weight: 700; line-height: 1.25;
  color: #1a2e2a; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.span-2x2 .card-title { font-size: 20px; }
.card-sub { margin: 4px 0 0; font-size: 12px; color: #5a726d; }
.card-desc {
  margin: 6px 0 0; font-size: 12px; line-height: 1.5; color: #5a726d;
  display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden;
  white-space: pre-wrap;
}
.card-action {
  display: inline-flex; align-items: center; gap: 4px; margin-top: 8px;
  color: #14665b; font-size: 12px; font-weight: 600; text-decoration: none;
}
/* 普通 1x1 卡专注方形图片，隐藏次要文字；跨列卡保留完整信息 */
.bento-card:not(.span-2x1):not(.span-2x2) .card-desc { display: none; }
.bento-card:not(.span-2x1):not(.span-2x2) .card-action { display: none; }
.span-2x1 .card-media { aspect-ratio: auto; height: 130px; }
.card-action:hover { text-decoration: underline; }
.card-action:focus-visible { outline: 2px solid #14665b; outline-offset: 2px; border-radius: 4px; }
.bento-card.anchor {
  border-color: transparent;
  background: linear-gradient(135deg, #14665b 0%, #0e4a43 100%);
  color: #fff;
  box-shadow: 0 2px 10px rgba(20, 102, 91, 0.12);
}
.bento-card.anchor:hover { box-shadow: 0 12px 40px rgba(20, 102, 91, 0.3); }
.bento-card.anchor .tag { background: rgba(255, 255, 255, 0.2); color: #fff; }
.bento-card.anchor .price { background: rgba(255, 255, 255, 0.18); color: #e5c84b; }
.bento-card.anchor .card-title { color: #fff; }
.bento-card.anchor .card-sub { color: rgba(255, 255, 255, 0.85); }
.bento-card.anchor .card-desc { color: rgba(255, 255, 255, 0.8); -webkit-line-clamp: 3; }
.bento-card.anchor .card-action { color: #e5c84b; }
.bento-card.anchor .card-media { background: rgba(255, 255, 255, 0.12); }
.bento-card.anchor .media-empty { color: rgba(255, 255, 255, 0.7); }
.skeleton { gap: 10px; justify-content: flex-end; }
.sk-line {
  height: 14px; border-radius: 8px;
  background: linear-gradient(90deg, #f4f4f5 25%, #ececee 50%, #f4f4f5 75%);
  background-size: 200% 100%; animation: shimmer 1.4s infinite linear;
}
.sk-lg { width: 60%; height: 20px; }
.sk-sm { width: 40%; }
@keyframes shimmer { to { background-position: -200% 0; } }

/* ===== 分页 ===== */
.pager {
  display: flex; align-items: center; justify-content: center; gap: 14px;
  margin-top: 24px;
}
.pager-btn {
  padding: 9px 18px; border: 1px solid #dfe6e3; border-radius: 10px;
  background: #fff; color: #14665b; font-family: inherit; font-size: 13px; font-weight: 600;
  cursor: pointer; transition: all 0.2s ease-out;
}
.pager-btn:hover:not(:disabled) { border-color: #14665b; background: #eef6f3; }
.pager-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.pager-btn:focus-visible { outline: 2px solid #14665b; outline-offset: 2px; }
.pager-info { font-size: 13px; color: #5a726d; }
.wall-empty {
  margin: 24px 0 0; padding: 32px 12px; text-align: center;
  color: #9aa8a4; font-size: 13px; background: #fafbfa;
  border: 1px dashed #dfe9e5; border-radius: 14px;
}
.bento-grid.is-page-loading { opacity: 0.55; transition: opacity 0.2s ease-out; }

@media (max-width: 640px) {
  .pick-mask { align-items: flex-end; padding: 0; }
  .pick-sheet { border-radius: 18px 18px 0 0; max-height: 86vh; }
  .mine-block { padding: 16px; border-radius: 14px; }
  .mine-head { flex-direction: column; }
  .mine-title { font-size: 17px; }
  .slot-name { font-size: 10px; padding: 4px 6px; }
  .bento-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: auto; }
  .bento-card, .span-2x1, .span-2x2 { grid-column: span 1; grid-row: span 1; min-height: 260px; }
  .span-2x2 { padding: 16px; }
  .span-2x2 .card-title { font-size: 18px; }
  .head-mark { display: none; }
}
@media (max-width: 420px) {
  .bento-grid { grid-template-columns: 1fr; }
  .span-2x1, .span-2x2 { grid-column: span 1; }
  .display { font-size: 20px; }
  .slot-empty > svg { width: 20px; height: 20px; }
  .sheet-body { padding: 14px 16px; }
  .sheet-head, .sheet-tabs, .sheet-foot { padding-left: 16px; padding-right: 16px; }
}
@media (prefers-reduced-motion: reduce) {
  .bento-card, .filter, .btn-primary { transition: none; }
  .bento-card:hover { transform: none; }
  .sk-line { animation: none; }
}
</style>
