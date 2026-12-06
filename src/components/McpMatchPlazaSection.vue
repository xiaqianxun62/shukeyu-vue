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

      <div class="match-grid" :class="{ fading: loading }">
        <article v-for="item in items" :key="item.id" class="match-card">
          <div class="match-top">
            <span class="match-date">{{ dateText(item.startDate) }}</span>
            <span v-if="item.fee && item.fee !== '免费'" class="match-fee">{{ item.fee }}</span>
            <span v-else-if="item.fee === '免费'" class="match-fee free">免费</span>
          </div>

          <h3 class="match-name">{{ item.name }}</h3>

          <p class="match-place">
            <span v-if="item.place">{{ item.place }}</span>
            <span v-else class="muted">地点待确认</span>
            <span v-if="item.organizer" class="muted"> · {{ item.organizer }}</span>
          </p>

          <div class="match-foot">
            <span
              class="deadline"
              :class="{ urgent: isUrgent(item.deadline) }"
            >
              {{ item.deadline ? `报名截止 ${deadlineText(item.deadline)}` : '报名时间以原文为准' }}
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
.matches-section { background: var(--bg); }

.match-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 12px;
  transition: opacity 0.2s ease-out;
}
.match-grid.fading { opacity: 0.55; }

.match-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px;
  background: var(--card);
  border: 1px solid var(--border-light);
  border-radius: 14px;
  box-shadow: 0 2px 8px rgba(20, 102, 91, 0.06);
  transition: transform 0.2s ease-out, box-shadow 0.2s ease-out;
}
.match-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 6px 16px rgba(20, 102, 91, 0.12);
}

.match-top { display: flex; align-items: center; gap: 8px; }
.match-date {
  font-size: 12px;
  font-weight: 700;
  color: var(--primary);
  background: var(--success-bg);
  border-radius: 999px;
  padding: 3px 10px;
}
.match-fee {
  font-size: 12px;
  font-weight: 600;
  color: #8a6a12;
  background: #fdf3d6;
  border-radius: 999px;
  padding: 3px 10px;
}
.match-fee.free { color: #14665b; background: #e0f1ec; }

.match-name {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.5;
  color: var(--text);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.match-place {
  margin: 0;
  font-size: 12px;
  color: var(--text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.match-place .muted { color: var(--text-muted); }

.match-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: auto;
  padding-top: 8px;
  border-top: 1px dashed var(--border-light);
}
.deadline { font-size: 12px; color: var(--text-muted); }
.deadline.urgent { color: #b04a3f; font-weight: 600; }
.match-link {
  flex-shrink: 0;
  font-size: 12px;
  font-weight: 700;
  color: var(--primary);
  text-decoration: none;
}
.match-link:hover { text-decoration: underline; }

.pager { display: flex; align-items: center; justify-content: center; gap: 14px; margin-top: 20px; }
.pager-btn {
  padding: 8px 16px; border: 1px solid var(--border, #dfe6e3); border-radius: 10px;
  background: var(--card); color: var(--primary); font-family: inherit; font-size: 13px;
  font-weight: 600; cursor: pointer; transition: all 0.2s ease-out;
}
.pager-btn:hover:not(:disabled) { border-color: var(--primary); background: var(--success-bg); }
.pager-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.pager-btn:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.pager-info { font-size: 13px; color: var(--text-muted); }

@media (min-width: 540px) {
  .match-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (min-width: 900px) {
  .match-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
</style>
