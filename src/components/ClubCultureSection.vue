<!-- 俱乐部文化：官网首页展示区块（公开读取 /settings/club-culture，enabled=0 或未配置时不渲染） -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { getClubCulture, type ClubCulture } from '../api/settings'
import SmartImage from './SmartImage.vue'

const culture = ref<ClubCulture | null>(null)

const visible = computed(() => !!culture.value && culture.value.enabled === '1' && !!culture.value.title)

/** 介绍正文按空行分段 */
const paragraphs = computed(() =>
  (culture.value?.intro ?? '')
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean),
)

const values = computed(() =>
  (culture.value?.values ?? '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean),
)

const photos = computed(() =>
  (culture.value?.photos ?? '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 6),
)

onMounted(async () => {
  try {
    culture.value = await getClubCulture()
  } catch {
    /* 公开接口失败静默降级：不展示区块即可 */
  }
})
</script>

<template>
  <section v-if="visible" id="culture" class="section section-alt">
    <div class="container">
      <div class="section-header">
        <h2 class="section-title">{{ culture?.title }}</h2>
        <p v-if="culture?.slogan" class="section-slogan">{{ culture?.slogan }}</p>
      </div>

      <div class="culture-body">
        <div v-if="paragraphs.length" class="culture-intro">
          <p v-for="(p, i) in paragraphs" :key="i">{{ p }}</p>
        </div>

        <ul v-if="values.length" class="culture-values">
          <li v-for="(v, i) in values" :key="i">
            <span class="value-dot"></span>{{ v }}
          </li>
        </ul>
      </div>

      <div v-if="photos.length" class="culture-photos">
        <div v-for="p in photos" :key="p" class="photo-card">
          <SmartImage :src="p" alt="俱乐部活动照片" />
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.section-slogan {
  margin-top: 6px;
  font-size: 15px;
  font-weight: 600;
  color: var(--primary);
  letter-spacing: 0.02em;
}

.culture-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 260px;
  gap: 24px;
  align-items: start;
}

.culture-intro p {
  margin: 0 0 12px;
  font-size: 15px;
  line-height: 1.9;
  color: var(--text);
  text-align: justify;
}
.culture-intro p:last-child {
  margin-bottom: 0;
}

.culture-values {
  list-style: none;
  margin: 0;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 16px;
  box-shadow: var(--shadow-sm, 0 2px 8px rgba(20, 102, 91, 0.06));
}
.culture-values li {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 14px;
  font-weight: 600;
  color: var(--text);
}
.value-dot {
  flex-shrink: 0;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--accent, #e5c84b);
}

.culture-photos {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
  margin-top: 24px;
}
.photo-card {
  aspect-ratio: 4 / 3;
  border-radius: 12px;
  overflow: hidden;
  box-shadow: var(--shadow-sm, 0 2px 8px rgba(20, 102, 91, 0.06));
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}
.photo-card:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-md, 0 8px 20px rgba(20, 102, 91, 0.12));
}
.photo-card :deep(img),
.photo-card :deep(canvas) {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

@media (max-width: 860px) {
  .culture-body {
    grid-template-columns: 1fr;
  }
  .culture-values {
    padding: 14px 16px;
  }
  .culture-photos {
    grid-template-columns: repeat(2, 1fr);
  }
}
</style>
