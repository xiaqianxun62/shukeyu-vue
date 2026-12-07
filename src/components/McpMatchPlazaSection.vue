<!-- 赛事广场：MCP 采集的外部赛事，管理员逐条上架后在此公开；未登录也能看 -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { listPublicMcpMatches, type McpMatch } from '../api/mcpMatch'

/** 一页 6 场：桌面 3 列 × 2 行，正好一屏 */
const PAGE_SIZE = 6

const items = ref<McpMatch[]>([])
const total = ref(0)
const pages = ref(0)
const page = ref(1)
const loading = ref(false)
const failed = ref(false)

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

/** 比赛日期 → 「12月20日 · 周日」；日期没抽出来就显示待定 */
function dateText(value: string | null): string {
  if (!value) return '日期待定'
  const [y, m, d] = value.split('-').map(Number)
  if (!y || !m || !d) return value
  const weekday = WEEKDAYS[new Date(y, m - 1, d).getDay()]
  return `${m}月${d}日 · ${weekday}`
}

/** 报名截止只到日，跨年时补上年份，免得把明年看成今年 */
function deadlineText(value: string | null): string {
  if (!value) return ''
  const [y, m, d] = value.split('-')
  if (!m || !d) return value
  return Number(y) === new Date().getFullYear() ? `${m}-${d}` : `${y}-${m}-${d}`
}

function isUrgent(value: string | null): boolean {
  if (!value) return false
  const days = (new Date(value + 'T00:00:00').getTime() - Date.now()) / 86400000
  return days >= 0 && days <= 7
}

function isPastDeadline(value: string | null): boolean {
  if (!value) return false
  return new Date(value + 'T23:59:59').getTime() < Date.now()
}

function deadlineLabel(value: string | null): string {
  if (!value) return '报名时间以原文为准'
  if (isPastDeadline(value)) return '报名已截止'
  return `报名截止 ${deadlineText(value)}`
}

async function load(target = page.value): Promise<void> {
  loading.value = true
  try {
    const res = await listPublicMcpMatches({ page: target, pageSize: PAGE_SIZE })
    items.value = res.items
    total.value = res.total
    pages.value = res.pages
    page.value = res.page
    failed.value = false
  } catch {
    // 公开接口失败就整块不展示，不在首页挂一个错误框
    failed.value = true
  } finally {
    loading.value = false
  }
}

function changePage(delta: number): void {
  const next = page.value + delta
  if (next < 1 || next > pages.value) return
  void load(next)
}

const visible = computed(() => !failed.value && items.value.length > 0)

onMounted(() => { void load(1) })
</script>

<template>
  <section v-if="visible" id="matches" class="section matches-section">
    <div class="container">
      <div class="section-header">
        <h2 class="section-title">赛事广场</h2>
        <p class="section-desc">校内外羽毛球赛事，人工核对后收录 · 共 {{ total }} 场</p>
      </div>

      <div class="match-grid" :class="{ fading: loading, 'is-single': items.length === 1 }">
        <article v-for="item in items" :key="item.id" class="match-card">
          <div class="match-top">
            <span class="match-date">{{ dateText(item.startDate) }}</span>
            <span v-if="item.fee && item.fee !== '免费'" class="match-fee">{{ item.fee }}</span>
            <span v-else-if="item.fee === '免费'" class="match-fee free">免费报名</span>
          </div>

          <h3 class="match-name">{{ item.name }}</h3>

          <p class="match-place">
            <svg class="place-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 21s-6-5.33-6-10a6 6 0 1 1 12 0c0 4.67-6 10-6 10Z" />
              <circle cx="12" cy="11" r="2" />
            </svg>
            <span class="place-text">
              <span v-if="item.place">{{ item.place }}</span>
              <span v-else class="muted">地点待确认</span>
            </span>
          </p>

          <p v-if="item.organizer" class="match-org">主办：{{ item.organizer }}</p>

          <div class="match-foot">
            <span
              class="deadline"
              :class="{ urgent: isUrgent(item.deadline), past: isPastDeadline(item.deadline) }"
            >
              {{ deadlineLabel(item.deadline) }}
            </span>
            <a
              v-if="item.link"
              class="match-link"
              :href="item.link"
              target="_blank"
              rel="noopener noreferrer"
            >
              查看原文 ↗
            </a>
          </div>
        </article>
      </div>

      <div v-if="pages > 1" class="pager">
        <button type="button" class="pager-btn" :disabled="page <= 1 || loading" @click="changePage(-1)">上一页</button>
        <span class="pager-info">第 {{ page }} / {{ pages }} 页</span>
        <button type="button" class="pager-btn" :disabled="page >= pages || loading" @click="changePage(1)">下一页</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.matches-section { background: var(--bg); padding: 12px 0 28px; }
.matches-section .container { max-width: 960px; }

.section-header { margin-bottom: 18px; }
.section-title {
  margin: 0 0 6px;
  font-size: 24px;
  font-weight: 800;
  color: var(--text);
  letter-spacing: 0.01em;
}
.section-desc { margin: 0; font-size: 13px; color: var(--text-muted); }

.match-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 20px;
  transition: opacity 0.2s ease-out;
}
.match-grid.fading { opacity: 0.55; }
.match-grid.is-single {
  max-width: 560px;
  margin: 0 auto;
  grid-template-columns: 1fr;
}

.match-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 22px 22px 18px;
  background: var(--card);
  border: 1px solid var(--border-light);
  border-radius: 18px;
  box-shadow: 0 6px 18px rgba(20, 102, 91, 0.08);
  transition: transform 0.22s ease-out, box-shadow 0.22s ease-out, border-color 0.22s ease-out;
  min-height: 190px;
}
.match-card:hover {
  transform: translateY(-4px);
  box-shadow: 0 14px 30px rgba(20, 102, 91, 0.16);
  border-color: var(--primary-light);
}

.match-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.match-date {
  font-size: 12px;
  font-weight: 700;
  color: var(--primary);
  background: var(--success-bg);
  border-radius: 999px;
  padding: 5px 12px;
  letter-spacing: 0.02em;
}
.match-fee {
  font-size: 12px;
  font-weight: 600;
  color: #8a6a12;
  background: #fdf3d6;
  border-radius: 999px;
  padding: 5px 12px;
}
.match-fee.free { color: #14665b; background: #e0f1ec; }

.match-name {
  margin: 2px 0 0;
  font-size: 18px;
  font-weight: 800;
  line-height: 1.35;
  color: var(--text);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.match-place {
  margin: 0;
  font-size: 13px;
  color: var(--text-muted);
  display: flex;
  align-items: flex-start;
  gap: 6px;
  line-height: 1.5;
}
.match-place .muted { color: var(--text-muted); }
.place-text {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.place-icon {
  width: 15px;
  height: 15px;
  flex-shrink: 0;
  margin-top: 2px;
  color: var(--primary);
  opacity: 0.85;
}

.match-org {
  margin: 0;
  font-size: 12px;
  color: var(--text-muted);
  padding-left: 21px;
}

.match-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: auto;
  padding-top: 14px;
  border-top: 1px dashed var(--border-light);
}
.deadline { font-size: 12px; color: var(--text-muted); font-weight: 500; }
.deadline.urgent { color: #b04a3f; font-weight: 600; }
.deadline.past { color: var(--text-muted); text-decoration: line-through; opacity: 0.7; }
.match-link {
  flex-shrink: 0;
  font-size: 12px;
  font-weight: 700;
  color: var(--primary);
  text-decoration: none;
  padding: 6px 12px;
  border-radius: 8px;
  background: var(--success-bg);
  transition: background 0.2s ease-out, transform 0.2s ease-out;
}
.match-link:hover { background: #d7ece5; text-decoration: none; transform: translateX(1px); }

.pager { display: flex; align-items: center; justify-content: center; gap: 14px; margin-top: 22px; }
.pager-btn {
  padding: 8px 16px; border: 1px solid var(--border, #dfe6e3); border-radius: 10px;
  background: var(--card); color: var(--primary); font-family: inherit; font-size: 13px;
  font-weight: 600; cursor: pointer; transition: all 0.2s ease-out;
}
.pager-btn:hover:not(:disabled) { border-color: var(--primary); background: var(--success-bg); }
.pager-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.pager-btn:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.pager-info { font-size: 13px; color: var(--text-muted); }

@media (max-width: 640px) {
  .matches-section .container { padding: 0 12px; }
  .match-grid { grid-template-columns: 1fr; gap: 14px; }
  .match-grid.is-single { max-width: none; }
  .match-card { padding: 18px 16px 14px; min-height: 0; }
  .match-name { font-size: 17px; }
  .match-link { padding: 5px 10px; }
}
</style>
