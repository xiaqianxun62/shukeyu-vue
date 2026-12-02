<!-- 俱乐部文化：官网首页展示区块（公开读取 /culture-info，数据落库；enabled=0 时不渲染） -->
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
  <section v-if="visible" id="culture" class="section section-alt culture-section">
    <div class="container">
      <header class="culture-header">
        <div class="culture-heading">
          <span class="culture-eyebrow">CLUB CULTURE</span>
          <h2 class="culture-title">{{ culture?.title }}</h2>
          <p v-if="culture?.slogan" class="culture-slogan">{{ culture?.slogan }}</p>
        </div>
        <svg class="culture-court-mark" viewBox="0 0 176 104" fill="none" aria-hidden="true">
          <rect x="1" y="1" width="174" height="102" rx="10" stroke="currentColor" stroke-opacity="0.28" />
          <line x1="88" y1="1" x2="88" y2="103" stroke="currentColor" stroke-opacity="0.28" />
          <line x1="24" y1="18" x2="24" y2="86" stroke="currentColor" stroke-opacity="0.18" />
          <line x1="152" y1="18" x2="152" y2="86" stroke="currentColor" stroke-opacity="0.18" />
          <line x1="24" y1="52" x2="152" y2="52" stroke="currentColor" stroke-opacity="0.18" />
          <circle cx="88" cy="52" r="5" fill="currentColor" fill-opacity="0.75" />
        </svg>
      </header>

      <div v-if="paragraphs.length || values.length" class="culture-body">
        <article v-if="paragraphs.length" class="culture-intro-card">
          <div class="card-label">
            <span class="label-line"></span>
            关于我们
          </div>
          <p v-for="(p, i) in paragraphs" :key="i" class="intro-paragraph">{{ p }}</p>
        </article>

        <aside v-if="values.length" class="culture-values-card">
          <div class="values-heading">
            <span class="values-kicker">OUR VALUES</span>
            <h3>我们的目标是什么</h3>
          </div>
          <ul class="values-list">
            <li v-for="(v, i) in values" :key="i" class="value-item">
              <span class="value-index">{{ String(i + 1).padStart(2, '0') }}</span>
              <span class="value-text">{{ v }}</span>
            </li>
          </ul>
        </aside>
      </div>

      <div v-if="photos.length" class="culture-photos">
        <div
          v-for="(p, index) in photos"
          :key="p"
          class="photo-card"
          :class="{ 'photo-card--feature': photos.length > 2 && index === 0 }"
        >
          <SmartImage :src="p" alt="俱乐部活动照片" />
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.culture-section {
  background:
    radial-gradient(circle at 8% 12%, rgba(229, 200, 75, 0.14), transparent 30%),
    linear-gradient(180deg, #ffffff 0%, #faf7f0 100%);
}

.culture-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
  margin-bottom: 30px;
}

.culture-heading {
  min-width: 0;
}

.culture-eyebrow {
  display: inline-block;
  margin-bottom: 8px;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.18em;
  color: var(--primary-light);
}

.culture-title {
  margin: 0;
  font-size: 26px;
  line-height: 1.25;
  font-weight: 800;
  color: var(--text);
  letter-spacing: 0.01em;
}

.culture-slogan {
  margin: 10px 0 0;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 5px 12px;
  border-radius: 999px;
  background: rgba(20, 102, 91, 0.08);
  color: var(--primary);
  font-size: 13px;
  font-weight: 600;
}

.culture-slogan::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent);
}

.culture-court-mark {
  flex-shrink: 0;
  width: 176px;
  height: 104px;
  color: var(--primary);
  opacity: 0.9;
}

.culture-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(250px, 320px);
  gap: 20px;
  align-items: stretch;
}

.culture-body:not(:has(.culture-values-card)) {
  grid-template-columns: 1fr;
}

.culture-intro-card,
.culture-values-card {
  position: relative;
  border: 1px solid var(--border-light);
  border-radius: 18px;
  box-shadow: var(--shadow-sm);
}

.culture-intro-card {
  padding: 26px 28px;
  background: var(--card);
  overflow: hidden;
}

.culture-intro-card::after {
  content: '';
  position: absolute;
  right: -42px;
  bottom: -54px;
  width: 180px;
  height: 180px;
  border: 18px solid rgba(20, 102, 91, 0.05);
  border-radius: 50%;
  pointer-events: none;
}

.card-label {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 18px;
  font-size: 13px;
  font-weight: 800;
  color: var(--primary);
}

.label-line {
  width: 24px;
  height: 3px;
  border-radius: 999px;
  background: var(--accent);
}

.intro-paragraph {
  position: relative;
  z-index: 1;
  margin: 0 0 12px;
  max-width: 66ch;
  font-size: 15px;
  line-height: 1.95;
  color: var(--text);
  text-align: justify;
}

.intro-paragraph:last-child {
  margin-bottom: 0;
}

.culture-values-card {
  padding: 22px;
  background: linear-gradient(150deg, rgba(20, 102, 91, 0.06), rgba(255, 255, 255, 0.96));
}

.values-heading {
  padding-bottom: 14px;
  margin-bottom: 14px;
  border-bottom: 1px solid var(--border-light);
}

.values-kicker {
  display: block;
  margin-bottom: 4px;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.16em;
  color: var(--primary-light);
}

.values-heading h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 800;
  color: var(--text);
}

.values-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.value-item {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 11px 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.82);
  border: 1px solid var(--border-light);
}

.value-index {
  flex-shrink: 0;
  min-width: 26px;
  height: 26px;
  padding: 0 6px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--primary);
  color: #fff;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.04em;
}

.value-text {
  font-size: 14px;
  line-height: 1.65;
  color: var(--text);
  font-weight: 600;
}

.culture-photos {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  margin-top: 20px;
}

.photo-card {
  aspect-ratio: 4 / 3;
  border-radius: 14px;
  overflow: hidden;
  background: var(--border-light);
  box-shadow: var(--shadow-sm);
  transition: transform 0.22s ease, box-shadow 0.22s ease;
}

.photo-card--feature {
  grid-column: span 2;
}

.photo-card:hover {
  transform: translateY(-3px);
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
  .culture-header {
    align-items: flex-start;
  }

  .culture-court-mark {
    width: 120px;
    height: 72px;
  }

  .culture-body {
    grid-template-columns: 1fr;
  }

  .culture-intro-card,
  .culture-values-card {
    padding: 20px;
  }

  .intro-paragraph {
    font-size: 14px;
    line-height: 1.8;
  }

  .culture-photos {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 520px) {
  .culture-section {
    padding: 42px 0;
  }

  .culture-header {
    margin-bottom: 22px;
  }

  .culture-court-mark {
    display: none;
  }

  .culture-title {
    font-size: 22px;
  }

  .culture-intro-card {
    padding: 20px 18px;
  }

  .photo-card--feature {
    grid-column: span 2;
  }
}
</style>
