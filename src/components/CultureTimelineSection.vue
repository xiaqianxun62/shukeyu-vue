<!-- 事件时间线：官网首页按时间轴展示俱乐部的每一件事（创立、获奖、赛事等），数据来自数据库 /culture-timeline -->
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { listCultureTimeline, type CultureTimelineItem } from '../api/cultureTimeline'
import SmartImage from './SmartImage.vue'

const items = ref<CultureTimelineItem[]>([])

function photoUrls(item: CultureTimelineItem): string[] {
  return (item.photos || '').split('\n').map((s) => s.trim()).filter(Boolean)
}

function formatDate(date: string): string {
  if (!date) return ''
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(date)
  if (!m) return date
  return `${m[1]}.${Number(m[2]).toString().padStart(2, '0')}${m[3] ? '.' + Number(m[3]).toString().padStart(2, '0') : ''}`
}

onMounted(async () => {
  try {
    items.value = await listCultureTimeline()
  } catch {
    /* 公开接口失败静默降级：不展示区块即可 */
  }
})
</script>

<template>
  <section v-if="items.length" id="culture-timeline" class="section section-alt">
    <div class="container">
      <div class="section-header">
        <h2 class="section-title">事件时间线</h2>
        <!-- <p class="section-desc">俱乐部创立、荣誉时刻、每一件值得记住的事</p> -->
      </div>

      <ol class="timeline">
        <li v-for="(item, i) in items" :key="item.id" class="timeline-item">
          <div class="timeline-axis">
            <span class="timeline-dot"></span>
            <span v-if="i < items.length - 1" class="timeline-line"></span>
          </div>
          <article class="timeline-card">
            <div class="timeline-meta">
              <time class="timeline-date" :datetime="item.eventDate">{{ formatDate(item.eventDate) }}</time>
              <span v-if="item.tag" class="timeline-tag">{{ item.tag }}</span>
            </div>
            <h3 class="timeline-title">{{ item.title }}</h3>
            <p v-if="item.description" class="timeline-desc">{{ item.description }}</p>
            <div v-if="photoUrls(item).length" class="timeline-photos">
              <div v-for="p in photoUrls(item)" :key="p" class="photo-card">
                <SmartImage :src="p" :alt="item.title" />
              </div>
            </div>
          </article>
        </li>
      </ol>
    </div>
  </section>
</template>

<style scoped>
.timeline {
  list-style: none;
  margin: 0 auto;
  padding: 0;
  max-width: 760px;
}
.timeline-item { display: flex; gap: 18px; }

.timeline-axis {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  flex-shrink: 0;
  width: 16px;
  padding-top: 6px;
}
.timeline-dot {
  position: relative;
  z-index: 1;
  flex-shrink: 0;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--card);
  border: 3px solid var(--primary);
  box-shadow: 0 0 0 4px var(--success-bg, #e0f1ec);
}
.timeline-line {
  flex: 1;
  width: 2px;
  min-height: 40px;
  margin-top: 4px;
  background: var(--border);
}

.timeline-card {
  flex: 1;
  min-width: 0;
  margin-bottom: 18px;
  padding: 16px 18px;
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 14px;
  box-shadow: var(--shadow-sm, 0 2px 8px rgba(20, 102, 91, 0.06));
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}
.timeline-card:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-md, 0 8px 20px rgba(20, 102, 91, 0.12));
}

.timeline-meta { display: flex; align-items: center; gap: 10px; }
.timeline-date {
  font-size: 12px;
  font-weight: 700;
  color: var(--primary);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
}
.timeline-tag {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 4px;
  background: #fdf6dc;
  color: #8a6d1a;
}
.timeline-title { margin: 6px 0 0; font-size: 16px; font-weight: 700; color: var(--text); }
.timeline-desc { margin: 6px 0 0; font-size: 14px; line-height: 1.8; color: var(--text-muted); white-space: pre-wrap; }

.timeline-photos {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 10px;
  margin-top: 12px;
}
.photo-card {
  aspect-ratio: 4 / 3;
  border-radius: 10px;
  overflow: hidden;
  box-shadow: var(--shadow-sm, 0 2px 8px rgba(20, 102, 91, 0.06));
}
.photo-card :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

@media (max-width: 520px) {
  .timeline-item { gap: 12px; }
  .timeline-card { padding: 13px 14px; }
  .timeline-title { font-size: 15px; }
  .timeline-photos { grid-template-columns: repeat(2, 1fr); }
}
</style>
