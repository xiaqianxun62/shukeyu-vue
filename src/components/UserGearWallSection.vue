<!-- 首页球友装备墙：公开分页展示球友自己的装备，一页 12 件 -->
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import {
  listPublicUserGear,
  type PublicUserGearItem,
  type PublicUserGearPage,
} from '../api/userGear'
import SmartImage from './SmartImage.vue'

const PAGE_SIZE = 12

const items = ref<PublicUserGearItem[]>([])
const page = ref(1)
const pages = ref(0)
const total = ref(0)
const loading = ref(false)
const failed = ref(false)

async function load(): Promise<void> {
  loading.value = true
  try {
    const result: PublicUserGearPage = await listPublicUserGear(page.value, PAGE_SIZE)
    items.value = result.items ?? []
    page.value = result.page || 1
    pages.value = result.pages || 0
    total.value = result.total || 0
    failed.value = false
  } catch {
    items.value = []
    pages.value = 0
    total.value = 0
    failed.value = true
  } finally {
    loading.value = false
  }
}

function goPage(target: number): void {
  if (target < 1 || target > pages.value || target === page.value || loading.value) return
  page.value = target
  void load()
  document.getElementById('user-gear-wall')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function firstPhoto(item: PublicUserGearItem): string {
  return (item.photos ?? '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)[0] ?? ''
}

function subtitle(item: PublicUserGearItem): string {
  return [item.brand, item.model].filter(Boolean).join(' · ')
}

function openCardLink(item: PublicUserGearItem): void {
  const url = (item.link || '').trim()
  if (!/^https?:\/\//i.test(url)) return
  window.open(url, '_blank', 'noopener,noreferrer')
}

onMounted(load)
</script>

<template>
  <section id="user-gear-wall" class="section section-alt gear-wall-section">
    <div class="container">
      <header class="gear-wall-header">
        <div>
          <span class="gear-wall-eyebrow">PLAYERS' GEAR</span>
          <h2 class="gear-wall-title">球友装备墙</h2>
          <!-- <p class="gear-wall-desc">看看大家正在用的球拍、球鞋与战袍，找到下一件趁手装备。</p> -->
        </div>
        <!-- <div class="gear-wall-count">
          <strong>{{ total }}</strong>
          <span>件球友装备</span>
        </div> -->
      </header>

      <div v-if="loading && !items.length" class="gear-grid gear-grid--skeleton">
        <div v-for="n in 8" :key="n" class="gear-skeleton"></div>
      </div>

      <div v-else-if="items.length" class="gear-grid" :class="{ 'is-loading': loading }">
        <article
          v-for="item in items"
          :key="item.id"
          class="gear-card"
          :class="{ 'is-link': !!item.link }"
          :role="item.link ? 'link' : undefined"
          :tabindex="item.link ? 0 : undefined"
          @click="openCardLink(item)"
          @keydown.enter="openCardLink(item)"
        >
          <div class="gear-photo">
            <SmartImage :src="firstPhoto(item)" :alt="item.name" />
            <span class="gear-category">{{ item.category }}</span>
          </div>
          <div class="gear-info">
            <h3 class="gear-name">{{ item.name }}</h3>
            <p v-if="subtitle(item)" class="gear-subtitle">{{ subtitle(item) }}</p>
            <div class="gear-owner">
              <span v-if="item.ownerAvatar" class="owner-avatar">
                <SmartImage :src="item.ownerAvatar" :alt="item.ownerName" />
              </span>
              <span v-else class="owner-avatar owner-avatar--text">{{ item.ownerName.charAt(0) }}</span>
              <span class="owner-name">{{ item.ownerName }}</span>
              <span v-if="item.price" class="gear-price">{{ item.price }}</span>
            </div>
            <span v-if="item.link" class="gear-link-hint">查看装备 ↗</span>
          </div>
        </article>
      </div>

      <p v-else class="gear-wall-empty">
        {{ failed ? '装备墙加载失败，请稍后重试' : '还没有球友晒出装备，来上传第一件吧' }}
      </p>

      <nav v-if="pages > 1" class="gear-pager" aria-label="球友装备分页">
        <button type="button" class="gear-pager-btn" :disabled="page <= 1 || loading" @click="goPage(page - 1)">
          上一页
        </button>
        <span class="gear-pager-info">第 {{ page }} / {{ pages }} 页 · 共 {{ total }} 件</span>
        <button type="button" class="gear-pager-btn" :disabled="page >= pages || loading" @click="goPage(page + 1)">
          下一页
        </button>
      </nav>
    </div>
  </section>
</template>

<style scoped>
.gear-wall-section {
  background: linear-gradient(180deg, #ffffff 0%, #faf7f0 100%);
}

.gear-wall-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  margin-bottom: 26px;
}

.gear-wall-eyebrow {
  display: inline-block;
  margin-bottom: 8px;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.18em;
  color: var(--primary-light, #2e8b57);
}

.gear-wall-title {
  margin: 0;
  font-size: 26px;
  font-weight: 800;
  color: var(--text, #1a2e2a);
}

.gear-wall-desc {
  margin: 8px 0 0;
  font-size: 14px;
  line-height: 1.7;
  color: var(--text-muted, #5a726d);
}

.gear-wall-count {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  padding: 10px 16px;
  border-radius: 12px;
  background: rgba(20, 102, 91, 0.08);
  color: var(--primary, #14665b);
}

.gear-wall-count strong {
  font-size: 22px;
  line-height: 1.1;
}

.gear-wall-count span {
  margin-top: 2px;
  font-size: 12px;
  font-weight: 600;
}

.gear-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  transition: opacity 0.2s ease;
}

.gear-grid.is-loading {
  opacity: 0.55;
}

.gear-card {
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--border-light, #eef4f1);
  border-radius: 14px;
  background: var(--card, #fff);
  box-shadow: var(--shadow-sm, 0 2px 8px rgba(20, 102, 91, 0.06));
  transition: transform 0.22s ease, box-shadow 0.22s ease;
}

.gear-card:hover {
  transform: translateY(-3px);
  box-shadow: var(--shadow-md, 0 8px 20px rgba(20, 102, 91, 0.12));
}

.gear-card.is-link { cursor: pointer; }
.gear-card.is-link:focus-visible { outline: 2px solid var(--primary, #14665b); outline-offset: 2px; }

.gear-photo {
  position: relative;
  aspect-ratio: 4 / 3;
  overflow: hidden;
  background: var(--border-light, #eef4f1);
}

.gear-photo :deep(img),
.gear-photo :deep(canvas) {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.gear-category {
  position: absolute;
  left: 10px;
  top: 10px;
  padding: 4px 9px;
  border-radius: 999px;
  background: rgba(20, 102, 91, 0.9);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
}

.gear-info {
  padding: 13px 14px 14px;
}

.gear-name {
  margin: 0;
  font-size: 14px;
  font-weight: 800;
  color: var(--text, #1a2e2a);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gear-subtitle {
  margin: 5px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--text-muted, #5a726d);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gear-owner {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--border-light, #eef4f1);
}

.owner-avatar {
  flex-shrink: 0;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  overflow: hidden;
  background: var(--primary, #14665b);
  color: #fff;
  font-size: 12px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.owner-avatar :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.owner-name {
  flex: 1;
  min-width: 0;
  font-size: 12px;
  color: var(--text-muted, #5a726d);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gear-price {
  flex-shrink: 0;
  font-size: 12px;
  font-weight: 800;
  color: var(--primary, #14665b);
}

.gear-link-hint {
  display: inline-flex;
  margin-top: 8px;
  color: var(--primary, #14665b);
  font-size: 11px;
  font-weight: 700;
}

.gear-grid--skeleton .gear-skeleton {
  aspect-ratio: 4 / 3.4;
  border-radius: 14px;
  background: linear-gradient(90deg, #f4f4f5 25%, #ececee 50%, #f4f4f5 75%);
  background-size: 200% 100%;
  animation: gear-shimmer 1.4s infinite linear;
}

@keyframes gear-shimmer {
  to { background-position: -200% 0; }
}

.gear-wall-empty {
  margin: 0;
  padding: 32px 12px;
  text-align: center;
  color: #9aa8a4;
  font-size: 13px;
  background: #fafbfa;
  border: 1px dashed #dfe9e5;
  border-radius: 14px;
}

.gear-pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  margin-top: 24px;
}

.gear-pager-btn {
  padding: 9px 18px;
  border: 1px solid #dfe6e3;
  border-radius: 10px;
  background: #fff;
  color: var(--primary, #14665b);
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s ease-out;
}

.gear-pager-btn:hover:not(:disabled) {
  border-color: var(--primary, #14665b);
  background: #eef6f3;
}

.gear-pager-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.gear-pager-info {
  font-size: 13px;
  color: var(--text-muted, #5a726d);
}

@media (max-width: 900px) {
  .gear-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .gear-wall-header {
    align-items: flex-start;
  }
  .gear-wall-count {
    display: none;
  }
}

@media (max-width: 520px) {
  .gear-wall-title {
    font-size: 22px;
  }
  .gear-grid {
    gap: 10px;
  }
  .gear-info {
    padding: 11px 12px 12px;
  }
}
</style>
