<!-- 球友装备墙 · 公共便当盒 + 我的装备卡：头图与四件装备并列，空槽加号引导，选图回填 -->
<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  listGearItems,
  GEAR_CATEGORY_ORDER,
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

function photos(item: { photos?: string | null }): string[] {
  return (item.photos || '').split('\n').map((s) => s.trim()).filter(Boolean)
}

/* ================= 我的装备卡 ================= */
const HEADER_SLOT = '头图'
const SLOT_CATEGORIES = ['球拍', '球包', '球鞋', '球线', '手胶'] as const
type SlotKey = typeof HEADER_SLOT | (typeof SLOT_CATEGORIES)[number]
const ALL_SLOTS: SlotKey[] = [...SLOT_CATEGORIES]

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
const pickBrand = ref('')
const selectedPhotoUrl = ref('')
const selectedGearId = ref<number | null>(null)
const libraryDetail = ref<GearItem | null>(null)
const libraryDetailPhotoIndex = ref(0)
const libraryDetailPhotos = computed<string[]>(() =>
  libraryDetail.value ? photos(libraryDetail.value) : [],
)
const uploading = ref(false)
const saving = ref(false)
const galleryInput = ref<HTMLInputElement | null>(null)

const libraryBrands = computed(() =>
  [...new Set(libraryItems.value.map((g) => (g.brand || '').trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'zh-CN')),
)
const libraryWithPhotos = computed(() =>
  libraryItems.value.filter((g) =>
    photos(g).length > 0 &&
    (!pickBrand.value || (g.brand || '').trim() === pickBrand.value),
  ),
)
/** 选图弹层的分类筛选项 */
const pickerCategories = computed(() => ['全部', ...GEAR_CATEGORY_ORDER])
const hasSelection = computed(() =>
  pickerTab.value === 'mine' ? !!selectedPhotoUrl.value : selectedGearId.value !== null,
)

function openPicker(cat: SlotKey): void {
  pickTarget.value = cat
  pickerOpen.value = true
  selectedPhotoUrl.value = ''
  selectedGearId.value = null
  keyword.value = ''
  pickBrand.value = ''
  // 给「球拍」选图就默认只看球拍，省得在 745 件里翻；头图不限类型
  pickCategory.value = cat === HEADER_SLOT ? '' : cat
  pickerTab.value = 'library'
  void loadMinePhotos()
  void searchLibrary()
}

function closePicker(): void {
  pickerOpen.value = false
  libraryDetail.value = null
}

function openLibraryDetail(item: GearItem): void {
  libraryDetail.value = item
  libraryDetailPhotoIndex.value = 0
}

function closeLibraryDetail(): void {
  libraryDetail.value = null
}

function openLibraryLink(item: GearItem): void {
  const url = (item.link || '').trim()
  if (!/^https?:\/\//i.test(url)) {
    fb.toast.error('该装备没有有效的参考链接')
    return
  }
  window.open(url, '_blank', 'noopener,noreferrer')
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
  pickBrand.value = ''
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

function tiltCard(e: PointerEvent): void {
  const el = e.currentTarget as HTMLElement | null
  if (!el) return
  const rect = el.getBoundingClientRect()
  const x = (e.clientX - rect.left) / rect.width - 0.5
  const y = (e.clientY - rect.top) / rect.height - 0.5
  el.style.setProperty('--rx', `${(-y * 7).toFixed(2)}deg`)
  el.style.setProperty('--ry', `${(x * 7).toFixed(2)}deg`)
  el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`)
  el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`)
}

function resetCard(e: PointerEvent): void {
  const el = e.currentTarget as HTMLElement | null
  if (!el) return
  el.style.setProperty('--rx', '0deg')
  el.style.setProperty('--ry', '0deg')
}

onMounted(() => {
  void loadMy()
})
</script>

<template>
  <section id="gear-showcase" class="section section-alt">
    <div class="container">
      <header class="bento-head">
        <div>
          <p class="eyebrow">BADMINTON GEAR</p>
          <h2 class="display">球友装备墙</h2>
          <!-- <p class="desc">球拍、球鞋、球线、手胶、球包——大家的选择都在这里</p> -->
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
            <!-- <p class="desc">头图与四件装备并列，空槽用图标加号引导点击</p> -->
          </div>
          <span class="mine-count">已上图 {{ filledCount }}/{{ ALL_SLOTS.length }}</span>
        </div>

        <div v-if="!isLoggedIn" class="mine-login">
          <p>登录后即可选择你的装备卡片</p>
          <button type="button" class="btn-primary" @click="emit('login')">登录 / 注册</button>
        </div>

        <div v-else-if="myLoading" class="mine-loading">装备卡加载中…</div>

        <article v-else class="gear-card" @pointermove="tiltCard" @pointerleave="resetCard">
          <!-- <button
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
          </button> -->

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
                :class="{ racket: cat === '球拍', bag: cat === '球包', shoes: cat === '球鞋', string: cat === '球线', handgrip: cat === '手胶' }"
              >
                <button
                  type="button"
                  class="slot-media"
                  :class="{ filled: !!photoOf(slotItem(cat)) }"
                  @click="openPicker(cat)"
                  @pointermove="tiltCard"
                  @pointerleave="resetCard"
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
                    </svg>                    <svg v-else-if="cat === '手胶'" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                      <rect x="7" y="6" width="18" height="5" rx="2" /><path d="M9 11v15M13 11v15M17 11v15M21 11v15M7 26h18" />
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
                <select v-model="pickBrand" class="pick-brand-select" aria-label="品牌筛选">
                  <option value="">全部品牌</option>
                  <option v-for="b in libraryBrands" :key="b" :value="b">{{ b }}</option>
                </select>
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
                <div
                  v-for="g in libraryWithPhotos"
                  :key="g.id"
                  class="thumb"
                  :class="{ selected: selectedGearId === g.id }"
                  role="button"
                  tabindex="0"
                  @click="selectedGearId = g.id"
                  @keydown.enter.prevent="selectedGearId = g.id"
                >
                  <SmartImage :src="photos(g)[0]" :alt="g.name" />
                  <span class="thumb-name">{{ g.name }}</span>
                  <button type="button" class="thumb-detail" @click.stop="openLibraryDetail(g)">详情</button>
                  <span v-if="selectedGearId === g.id" class="thumb-check" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 4.5 4.5L19 7" /></svg>
                  </span>
                </div>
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

    <!-- 装备库详情弹层 -->
    <Teleport to="body">
      <div v-if="libraryDetail" class="pick-mask gear-detail-mask" @click.self="closeLibraryDetail">
        <div class="gear-detail-sheet" role="dialog" aria-modal="true" :aria-label="libraryDetail.name">
          <div class="sheet-head">
            <h3>装备详情</h3>
            <button type="button" class="pick-close" aria-label="关闭详情" @click="closeLibraryDetail">×</button>
          </div>

          <div class="gear-detail-body">
            <div class="gear-detail-main">
              <div class="gear-detail-media">
                <div class="gear-detail-hero">
                  <img
                    v-if="libraryDetailPhotos.length"
                    :src="libraryDetailPhotos[libraryDetailPhotoIndex] || libraryDetailPhotos[0]"
                    :alt="libraryDetail.name"
                  />
                  <div v-else class="gear-detail-empty">暂无图片</div>
                </div>
                <div v-if="libraryDetailPhotos.length > 1" class="gear-detail-thumbs">
                  <button
                    v-for="(p, i) in libraryDetailPhotos"
                    :key="p"
                    type="button"
                    class="gear-detail-thumb"
                    :class="{ active: i === libraryDetailPhotoIndex }"
                    @click="libraryDetailPhotoIndex = i"
                  >
                    <SmartImage :src="p" :alt="libraryDetail.name" />
                  </button>
                </div>
              </div>

              <div class="gear-detail-info">
                <span class="gear-detail-category">{{ libraryDetail.category }}</span>
                <h4>{{ libraryDetail.name }}</h4>
                <p class="gear-detail-subtitle">
                  {{ [libraryDetail.brand, libraryDetail.model].filter(Boolean).join(' · ') || '—' }}
                </p>

                <div v-if="libraryDetail.price" class="gear-detail-price">
                  <span>参考价格</span>
                  <strong>{{ libraryDetail.price }}</strong>
                </div>

                <dl class="gear-detail-meta">
                  <div><dt>货号</dt><dd>{{ libraryDetail.skuCode || '—' }}</dd></div>
                  <div><dt>系列</dt><dd>{{ libraryDetail.series || '—' }}</dd></div>
                  <div><dt>产地</dt><dd>{{ libraryDetail.originPlace || '—' }}</dd></div>
                  <div><dt>卡片</dt><dd>{{ libraryDetail.tileSize || '1x1' }}</dd></div>
                </dl>
              </div>
            </div>

            <div class="gear-detail-bottom">
              <div class="gear-detail-description">
                <span>装备简介</span>
                <p>{{ libraryDetail.description || '暂无简介' }}</p>
              </div>

              <div class="gear-detail-link">
                <span>参考链接</span>
                <strong>{{ libraryDetail.link || '暂无参考链接' }}</strong>
              </div>
            </div>
          </div>

          <div class="sheet-foot">
            <button type="button" class="btn-ghost" @click="closeLibraryDetail">关闭</button>
            <button
              type="button"
              class="btn-primary"
              :disabled="!libraryDetail.link"
              @click="openLibraryLink(libraryDetail)"
            >打开参考链接</button>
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
  margin-bottom: 32px; padding: 24px;
  background: linear-gradient(180deg, #ffffff 0%, #f7faf8 100%);
  border: 1px solid #dfe9e5; border-radius: 20px;
  box-shadow: 0 10px 30px rgba(20, 102, 91, 0.08);
}
.mine-head {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 12px;
  margin-bottom: 18px;
}
.mine-title { margin: 0; font-size: 20px; font-weight: 800; color: #1a2e2a; letter-spacing: -0.01em; }
.mine-count {
  flex-shrink: 0; padding: 6px 12px; border-radius: 999px;
  background: linear-gradient(135deg, #fff4c7 0%, #ffe9a8 100%);
  color: #8a6d1a; font-size: 12px; font-weight: 700;
  box-shadow: 0 2px 8px rgba(229, 200, 75, 0.25);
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
  transform-style: preserve-3d;
  transform: perspective(1000px) rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg));
  transition: transform 0.12s ease-out, box-shadow 0.2s ease-out;
  will-change: transform;
  box-shadow:
    calc(var(--ry, 0deg) * -0.5) 16px 28px rgba(11, 40, 35, 0.16),
    0 4px 12px rgba(11, 40, 35, 0.08);
}
.gear-card .gear-body {
  transform: translateZ(16px);
}
.gear-card .slots-grid {
  transform: translateZ(24px);
}
.gear-card .slot-media {
  transform: translateZ(8px);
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
  grid-template-columns: repeat(4, minmax(0, 1fr));
  grid-template-rows: repeat(2, minmax(0, 1fr));
  aspect-ratio: 2 / 1;
  gap: 10px;
}
.slot.racket { grid-column: 1; grid-row: 1 / 3; }
.slot.bag { grid-column: 2 / 5; grid-row: 1; }
.slot.shoes { grid-column: 2; grid-row: 2; }
.slot.string { grid-column: 3; grid-row: 2; }
.slot.handgrip { grid-column: 4; grid-row: 2; }
.slot { position: relative; min-width: 0; min-height: 0; }
.slot-media {
  position: relative; display: block; width: 100%; height: 100%; padding: 0;
  border: 1px solid #e3ece8; border-radius: 14px; overflow: hidden;
  background: linear-gradient(180deg, #ffffff 0%, #f0f6f3 100%);
  cursor: pointer;
  transform-style: preserve-3d;
  transform: perspective(900px) rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg));
  transition: transform 0.14s ease-out, box-shadow 0.22s ease-out, border-color 0.2s;
  will-change: transform;
  box-shadow: 0 6px 18px rgba(20, 102, 91, 0.08);
}
.slot-media :deep(img) {
  width: 100%; height: 100%; object-fit: contain; display: block;
  padding: 8px; transform: translateZ(14px);
  filter: drop-shadow(0 10px 14px rgba(11, 40, 35, 0.12));
}
.slot-media:hover {
  border-color: #14665b;
  box-shadow: 0 12px 28px rgba(20, 102, 91, 0.14);
}
.slot-empty {
  position: relative; width: 100%; height: 100%;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px;
  color: #14665b;
  border: 1px dashed #c9ddd6; border-radius: 14px;
  background: linear-gradient(180deg, #f7faf8 0%, #eef5f1 100%);
}
.slot-empty > svg { width: 26px; height: 26px; opacity: 0.7; }
.slot-empty span:last-child {
  font-size: 11px; font-weight: 600; color: #5a726d;
}
.slot-plus {
  position: absolute; top: 8px; right: 8px; width: 20px; height: 20px;
  display: flex; align-items: center; justify-content: center;
  border-radius: 50%; background: #e5c84b; color: #1a2e2a;
  font-size: 14px; line-height: 1; font-weight: 700;
  box-shadow: 0 2px 6px rgba(229, 200, 75, 0.35);
}
.slot-name {
  position: absolute; left: 8px; bottom: 8px; z-index: 2;
  padding: 4px 9px; border-radius: 999px;
  background: rgba(255, 255, 255, 0.9); color: #14665b;
  font-size: 11px; font-weight: 700; text-align: left;
  box-shadow: 0 2px 8px rgba(11, 40, 35, 0.08);
  transform: translateZ(18px);
}
.slot-media.filled .slot-name {
  background: rgba(11, 40, 35, 0.72); color: #fff;
}
.slot-clear {
  position: absolute; top: 8px; right: 8px; z-index: 3;
  width: 22px; height: 22px; padding: 0;
  border: none; border-radius: 50%; background: rgba(11, 40, 35, 0.62); color: #fff;
  font-size: 13px; line-height: 22px; cursor: pointer;
  opacity: 0; transform: translateZ(20px);
  transition: opacity 0.16s ease, transform 0.16s ease;
}
.slot:hover .slot-clear,
.slot-media:hover + .slot-clear {
  opacity: 1;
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
.pick-brand-select {
  min-width: 110px; max-width: 140px; padding: 9px 10px;
  border: 1px solid #dfe6e3; border-radius: 9px;
  background: #fff; color: #1a2e2a; font-family: inherit; font-size: 13px;
}
.pick-brand-select:focus { outline: none; border-color: #14665b; box-shadow: 0 0 0 3px rgba(20, 102, 91, 0.1); }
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
.thumb-detail {
  position: absolute; left: 6px; top: 6px; z-index: 2;
  padding: 3px 8px; border: none; border-radius: 999px;
  background: rgba(20, 102, 91, 0.9); color: #fff;
  font-size: 11px; font-weight: 700; cursor: pointer;
}
.thumb-detail:hover { background: #14665b; }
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

/* ===== 装备库详情弹层 ===== */
.gear-detail-mask { z-index: 2200; }
.gear-detail-sheet {
  width: 760px; max-width: 100%; max-height: min(88vh, 720px);
  display: flex; flex-direction: column;
  background: #fff; border-radius: 18px; overflow: hidden;
  box-shadow: 0 24px 72px rgba(11, 40, 35, 0.32);
}
.gear-detail-body { display: flex; flex-direction: column; max-height: calc(88vh - 110px); overflow-y: auto; }
.gear-detail-main { display: grid; grid-template-columns: minmax(220px, 320px) minmax(0, 1fr); flex-shrink: 0; }
.gear-detail-media { display: flex; flex-direction: column; justify-content: center; padding: 20px; background: #f4f7f5; border-right: 1px solid #eef4f1; }
.gear-detail-hero {
  display: flex; align-items: center; justify-content: center;
  width: 100%; aspect-ratio: 1 / 1; border-radius: 14px; overflow: hidden;
  background: #fff; box-shadow: 0 8px 24px rgba(20, 102, 91, 0.10);
}
.gear-detail-hero img { width: 100%; height: 100%; object-fit: contain; padding: 12px; }
.gear-detail-empty { color: #9aa8a4; font-size: 12px; }
.gear-detail-thumbs { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-top: 12px; }
.gear-detail-thumb {
  width: 58px; height: 58px; padding: 0; border: 2px solid transparent; border-radius: 10px;
  overflow: hidden; background: #fff; cursor: pointer;
}
.gear-detail-thumb.active { border-color: #14665b; }
.gear-detail-thumb :deep(img) { width: 100%; height: 100%; object-fit: cover; display: block; }
.gear-detail-info { padding: 20px; }
.gear-detail-bottom { padding: 0 20px 20px; }
.gear-detail-category {
  display: inline-block; padding: 4px 10px; border-radius: 999px;
  background: #e0f1ec; color: #14665b; font-size: 11px; font-weight: 700;
}
.gear-detail-info h4 { margin: 10px 0 4px; font-size: 18px; line-height: 1.35; color: #1a2e2a; overflow-wrap: anywhere; }
.gear-detail-subtitle { margin: 0; color: #5a726d; font-size: 12px; overflow-wrap: anywhere; }
.gear-detail-price {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  margin-top: 14px; padding: 10px 12px; border-radius: 10px; background: #fff8dd;
}
.gear-detail-price span { color: #8a6d1a; font-size: 12px; }
.gear-detail-price strong { color: #8a6d1a; font-size: 16px; }
.gear-detail-meta { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin: 14px 0; }
.gear-detail-meta div { padding: 9px 10px; border: 1px solid #eef4f1; border-radius: 9px; background: #fff; }
.gear-detail-meta dt { color: #5a726d; font-size: 11px; }
.gear-detail-meta dd { margin: 3px 0 0; color: #1a2e2a; font-size: 12px; font-weight: 600; overflow-wrap: anywhere; }
.gear-detail-description { padding: 11px 12px; border: 1px solid #eef4f1; border-radius: 9px; background: #fff; }
.gear-detail-description span { color: #5a726d; font-size: 11px; }
.gear-detail-description p { margin: 5px 0 0; color: #1a2e2a; font-size: 12px; line-height: 1.7; white-space: pre-wrap; }
.gear-detail-link { margin-top: 12px; padding: 10px 12px; border: 1px dashed #c5d3cd; border-radius: 9px; background: #faf7f0; }
.gear-detail-link span { color: #5a726d; font-size: 11px; }
.gear-detail-link strong { display: block; margin-top: 3px; color: #14665b; font-size: 12px; font-weight: 600; overflow-wrap: anywhere; }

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
.bento-card.is-link { cursor: pointer; }
.bento-card.is-link:focus-visible { outline: 2px solid #14665b; outline-offset: 2px; }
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
  .slots-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-template-rows: auto; aspect-ratio: auto; gap: 8px; }
  .slot.racket, .slot.bag, .slot.shoes, .slot.string, .slot.handgrip { grid-column: auto; grid-row: auto; aspect-ratio: 1 / 1; }
  .slot-name { font-size: 10px; padding: 4px 6px; }
  .bento-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: auto; }
  .bento-card, .span-2x1, .span-2x2 { grid-column: span 1; grid-row: span 1; min-height: 260px; }
  .span-2x2 { padding: 16px; }
  .span-2x2 .card-title { font-size: 18px; }
  .head-mark { display: none; }
  .search-row { flex-wrap: wrap; }
  .pick-brand-select { max-width: none; flex: 1; }
  .gear-detail-sheet { border-radius: 18px 18px 0 0; max-height: 88vh; }
  .gear-detail-main { grid-template-columns: 1fr; }
  .gear-detail-media { border-right: none; border-bottom: 1px solid #eef4f1; }
  .gear-detail-bottom { padding: 0 16px 16px; }
  .gear-detail-meta { grid-template-columns: 1fr; }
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
  .gear-card { transform: none !important; transition: none !important; }
  .gear-card::after { display: none; }
  .slot-media { transform: none !important; transition: none !important; }
  .slot-media::after { display: none; }
  .sk-line { animation: none; }
}
</style>
