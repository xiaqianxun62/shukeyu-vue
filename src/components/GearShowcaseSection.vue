<!-- 球友装备墙 · 便当盒布局：4 栏网格，尺寸分主次，管理端选择展示装备与卡片尺寸，数据落库 -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { listGearItems, type GearItem } from '../api/gear'
import SmartImage from './SmartImage.vue'

const items = ref<GearItem[]>([])
const loading = ref(true)
const failed = ref(false)

/** 分类筛选：全部 + 数据中出现的分类（按推荐顺序） */
const CATEGORY_ORDER = ['球拍', '球鞋', '球线', '手胶', '球包']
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

function photos(item: GearItem): string[] {
  return (item.photos || '').split('\n').map((s) => s.trim()).filter(Boolean)
}

onMounted(async () => {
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
  <section v-if="loading || (!failed && items.length)" id="gear-showcase" class="bento-section">
    <div class="bento-wrap">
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

      <!-- 便当盒网格 -->
      <div v-else class="bento-grid">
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
  </section>
</template>

<style scoped>
.bento-section {
  padding: 64px 24px;
  background: #fafafa;
  font-family: 'Inter', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif;
}
.bento-wrap { max-width: 1152px; margin: 0 auto; }

.bento-head {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 24px;
  margin-bottom: 32px;
}
.eyebrow {
  margin: 0 0 8px; font-size: 12px; font-weight: 600; letter-spacing: 0.02em;
  color: #14665b; text-transform: uppercase;
}
.display {
  margin: 0; font-size: 32px; font-weight: 700; line-height: 1.15; letter-spacing: -0.02em;
  color: #18181b;
}
.desc { margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: #5a726d; }
.head-mark {
  flex-shrink: 0; width: 48px; height: 48px; border-radius: 16px;
  display: flex; align-items: center; justify-content: center;
  background: #e0f1ec; color: #14665b;
}
.head-mark svg { width: 28px; height: 28px; }

.filters { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 24px; }
.filter {
  padding: 8px 16px; border: 1px solid #f4f4f5; border-radius: 12px;
  background: #fff; color: #5a726d; font-family: inherit; font-size: 14px; font-weight: 500;
  cursor: pointer; transition: all 0.2s ease-out;
}
.filter:hover { border-color: #14665b; color: #14665b; }
.filter.active { background: #14665b; border-color: #14665b; color: #fff; }
.filter:focus-visible { outline: 2px solid #14665b; outline-offset: 2px; }

/* 便当盒网格：4 栏、16px 统一间隙、180px 行高基准 */
.bento-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  grid-auto-rows: 180px;
  gap: 16px;
}
.span-2x1 { grid-column: span 2; }
.span-2x2 { grid-column: span 2; grid-row: span 2; }

.bento-card {
  position: relative; display: flex; flex-direction: column;
  min-width: 0; overflow: hidden;
  padding: 24px; border: 1px solid #f4f4f5; border-radius: 24px;
  background: #fff; box-shadow: 0 2px 10px rgba(0, 0, 0, 0.02);
  transition: transform 300ms ease-out, box-shadow 300ms ease-out;
}
.bento-card:hover {
  transform: translateY(-4px) scale(1.01);
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.08);
}
.bento-card:focus-within { outline: 2px solid #14665b; outline-offset: 2px; }
.span-2x2 { padding: 32px; }

.card-media {
  flex: 1; min-height: 0; margin: -8px -8px 12px; border-radius: 16px;
  overflow: hidden; background: #fafafa;
}
.card-media :deep(img) { width: 100%; height: 100%; object-fit: cover; display: block; }
.media-empty {
  width: 100%; height: 100%; display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: 6px;
  color: #9aa8a4; font-size: 12px;
}
.media-empty svg { width: 32px; height: 32px; opacity: 0.6; }

.card-body { flex-shrink: 0; }
.card-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.tag {
  padding: 2px 8px; border-radius: 8px; background: #e0f1ec; color: #14665b;
  font-size: 12px; font-weight: 600; letter-spacing: 0.02em;
}
.price { font-size: 12px; font-weight: 700; color: #8a6d1a; white-space: nowrap; }
.card-title {
  margin: 8px 0 0; font-size: 16px; font-weight: 600; line-height: 1.25; color: #18181b;
}
.span-2x2 .card-title { font-size: 24px; }
.card-sub { margin: 4px 0 0; font-size: 14px; color: #14665b; }
.card-desc {
  margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: #5a726d;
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

/* 平板 2 列、手机 1 列：尺寸降级，顺序不变 */
@media (max-width: 1024px) {
  .bento-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 640px) {
  .bento-section { padding: 48px 16px; }
  .bento-grid { grid-template-columns: 1fr; grid-auto-rows: auto; }
  .bento-card, .span-2x1, .span-2x2 { grid-column: span 1; grid-row: span 1; min-height: 260px; }
  .span-2x2 { padding: 24px; }
  .span-2x2 .card-title { font-size: 20px; }
  .bento-head { margin-bottom: 24px; }
  .display { font-size: 24px; }
  .head-mark { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .bento-card, .filter { transition: none; }
  .bento-card:hover { transform: none; }
  .sk-line { animation: none; }
}
</style>
