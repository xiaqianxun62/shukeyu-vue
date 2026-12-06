<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useAuth } from '../composables/useAuth'
import * as mcpApi from '../api/mcpMatch'
import LoadingSpinner from '../components/ui/LoadingSpinner.vue'

const emit = defineEmits<{ back: [] }>()
const { isLoggedIn, has } = useAuth()

const PAGE_SIZE = 20

const loading = ref(true)
const list = ref<mcpApi.McpMatch[]>([])
const total = ref(0)
const pages = ref(0)
const page = ref(1)
const error = ref('')
const keyword = ref('')
const source = ref('')
const status = ref<mcpApi.McpMatchStatus>('all')
const shelf = ref<mcpApi.McpMatchShelf>('all')
const deletingId = ref<number | null>(null)
const togglingId = ref<number | null>(null)

const canAccess = computed(() => isLoggedIn.value && has('tournament:manage'))

/** 日期维度筛选（后端按 start_date 判断，不涉及报名状态） */
const STATUS_TABS: { value: mcpApi.McpMatchStatus; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'upcoming', label: '即将开始' },
  { value: 'past', label: '已结束' },
  { value: 'undated', label: '日期待定' },
]

/** 上架状态：MCP 直推的线索默认待审核，确认后才进赛事广场 */
const SHELF_TABS: { value: mcpApi.McpMatchShelf; label: string }[] = [
  { value: 'all', label: '全部状态' },
  { value: 'pending', label: '待审核' },
  { value: 'online', label: '已上架' },
]

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const res = await mcpApi.listMcpMatches({
      page: page.value,
      pageSize: PAGE_SIZE,
      keyword: keyword.value,
      source: source.value,
      status: status.value,
      published: shelf.value,
    })
    list.value = res.items
    total.value = res.total
    pages.value = res.pages
    page.value = res.page
  } catch (e) {
    error.value = e instanceof Error ? e.message : '加载失败'
  } finally {
    loading.value = false
  }
}

/** 换筛选条件一律回到第 1 页，否则会停在越界页码上看到空列表 */
function applyFilter(): void {
  page.value = 1
  load()
}

function pickStatus(value: mcpApi.McpMatchStatus): void {
  if (status.value === value) return
  status.value = value
  applyFilter()
}

function pickShelf(value: mcpApi.McpMatchShelf): void {
  if (shelf.value === value) return
  shelf.value = value
  applyFilter()
}

async function togglePublished(item: mcpApi.McpMatch): Promise<void> {
  const next = item.published !== 1
  if (next && !window.confirm(`把「${item.name}」上架到赛事广场？球友未登录也能看到。`)) return
  togglingId.value = item.id
  try {
    await mcpApi.setMcpMatchPublished(item.id, next)
    await load()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '操作失败'
  } finally {
    togglingId.value = null
  }
}

function changePage(delta: number): void {
  const next = page.value + delta
  if (next < 1 || next > pages.value) return
  page.value = next
  load()
}

async function remove(item: mcpApi.McpMatch): Promise<void> {
  if (!window.confirm(`删除线索「${item.name}」？删掉后 MCP 再抓到同一条会重新入库。`)) return
  deletingId.value = item.id
  try {
    await mcpApi.deleteMcpMatch(item.id)
    // 删掉本页最后一条时退回上一页，避免停在空页
    if (list.value.length === 1 && page.value > 1) page.value -= 1
    await load()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '删除失败'
  } finally {
    deletingId.value = null
  }
}

/** 2026-12-20 → 12-20；跨年时保留年份，免得把往届看成今年 */
function shortDate(value: string | null): string {
  if (!value) return '—'
  const [y, m, d] = value.split('-')
  if (!m || !d) return value
  return Number(y) === new Date().getFullYear() ? `${m}-${d}` : `${y}-${m}-${d}`
}

/** 2026-12-06T10:00:00 → 12-06 10:00 */
function shortTime(iso: string): string {
  if (!iso) return ''
  return iso.replace('T', ' ').slice(5, 16)
}

function isPast(item: mcpApi.McpMatch): boolean {
  if (!item.startDate) return false
  const today = new Date().toISOString().slice(0, 10)
  return item.startDate < today
}

function sourceLabel(value: string | null): string {
  if (value === 'wechat') return '公众号'
  if (value === 'web') return '网页'
  if (value === 'mcp') return 'MCP'
  return value || '未知'
}

onMounted(() => {
  if (canAccess.value) load()
  else loading.value = false
})
</script>

<template>
  <div class="admin-page">
    <header class="top">
      <button class="back" @click="emit('back')">← 返回官网</button>
      <div class="title">
        <h1>赛事线索</h1>
        <p class="subtitle">
          badminton-scout MCP 每天抓取的外部赛事通知 · 共 {{ total }} 条
        </p>
      </div>
      <button class="btn primary refresh-btn" :disabled="loading" @click="load">
        <LoadingSpinner v-if="loading" :size="12" light label="" />
        刷新
      </button>
    </header>

    <section v-if="!canAccess" class="denied">
      <h2>需要赛事管理权限</h2>
      <p>请用管理员账号登录后再访问此页面。</p>
      <button class="btn primary" @click="emit('back')">返回</button>
    </section>

    <section v-else class="content">
      <div class="toolbar">
        <input
          v-model="keyword"
          class="search-input"
          placeholder="搜赛事名称 / 地点 / 主办方"
          @keyup.enter="applyFilter"
        />
        <select v-model="source" class="source-select" @change="applyFilter">
          <option value="">全部来源</option>
          <option value="wechat">公众号</option>
          <option value="web">网页</option>
        </select>
        <button class="btn primary" :disabled="loading" @click="applyFilter">
          <LoadingSpinner v-if="loading" :size="12" light label="" />
          搜索
        </button>
      </div>

      <div class="chips">
        <button
          v-for="tab in STATUS_TABS"
          :key="tab.value"
          type="button"
          class="chip"
          :class="{ active: status === tab.value }"
          @click="pickStatus(tab.value)"
        >
          {{ tab.label }}
        </button>
        <span class="chip-divider"></span>
        <button
          v-for="tab in SHELF_TABS"
          :key="tab.value"
          type="button"
          class="chip shelf"
          :class="{ active: shelf === tab.value }"
          @click="pickShelf(tab.value)"
        >
          {{ tab.label }}
        </button>
      </div>

      <!-- 骨架屏 -->
      <table v-if="loading" class="table skeleton" aria-label="赛事线索加载中">
        <tbody>
          <tr v-for="n in 6" :key="n">
            <td>
              <div class="sk-line sk-w40"></div>
              <div class="sk-line sk-w60 sk-mt6"></div>
            </td>
          </tr>
        </tbody>
      </table>

      <div v-else-if="error" class="state">
        <span class="state-ic err">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.4v.1" />
          </svg>
        </span>
        <p class="state-text">{{ error }}</p>
        <button class="btn primary" @click="load">重新加载</button>
      </div>

      <div v-else-if="list.length === 0" class="state">
        <span class="state-ic">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M7 4h10a2 2 0 0 1 2 2v14l-7-3-7 3V6a2 2 0 0 1 2-2Z" />
          </svg>
        </span>
        <p class="state-text">
          {{ total === 0 && status === 'all' && shelf === 'all' && !keyword && !source ? '线索池还是空的' : '没有符合条件的线索' }}
        </p>
        <p class="state-hint">
          MCP 侧 save_match 抓到赛事后会推送到
          <code>POST /api/mcp/matches</code>，按「名称 + 日期」去重，所以同一条不会重复出现。
        </p>
      </div>

      <template v-else>
        <table class="table">
          <thead>
            <tr>
              <th>赛事</th>
              <th>比赛日期</th>
              <th>报名截止</th>
              <th>地点 / 主办方</th>
              <th>费用</th>
              <th>来源</th>
              <th>状态</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in list" :key="item.id" :class="{ past: isPast(item) }">
              <td class="name-cell" data-label="赛事">
                <span class="name">{{ item.name }}</span>
                <span class="meta">入库 {{ shortTime(item.createTime) }}</span>
              </td>
              <td class="date-cell" data-label="比赛日期">
                <span>{{ shortDate(item.startDate) }}</span>
                <span v-if="isPast(item)" class="tag off">已结束</span>
                <span v-else-if="!item.startDate" class="tag off">待定</span>
              </td>
              <td class="date-cell" data-label="报名截止">{{ shortDate(item.deadline) }}</td>
              <td data-label="地点 / 主办方">
                <span class="name">{{ item.place || '—' }}</span>
                <span v-if="item.organizer" class="meta">{{ item.organizer }}</span>
              </td>
              <td data-label="费用">{{ item.fee || '—' }}</td>
              <td data-label="来源">
                <span class="tag ok">{{ sourceLabel(item.source) }}</span>
              </td>
              <td data-label="状态">
                <span class="tag" :class="item.published === 1 ? 'online' : 'pending'">
                  {{ item.published === 1 ? '已上架' : '待审核' }}
                </span>
                <button
                  class="link-btn"
                  :disabled="togglingId === item.id || (isPast(item) && item.published !== 1)"
                  :title="isPast(item) && item.published !== 1 ? '已结束的赛事不会出现在赛事广场' : ''"
                  @click="togglePublished(item)"
                >
                  {{ togglingId === item.id ? '处理中…' : item.published === 1 ? '下架' : '上架' }}
                </button>
              </td>
              <td class="ops" data-label="操作">
                <a
                  v-if="item.link"
                  class="link-btn"
                  :href="item.link"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  原文 ↗
                </a>
                <button
                  class="link-btn danger"
                  :disabled="deletingId === item.id"
                  @click="remove(item)"
                >
                  {{ deletingId === item.id ? '删除中…' : '删除' }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>

        <div class="pager">
          <button class="btn" :disabled="page <= 1 || loading" @click="changePage(-1)">上一页</button>
          <span class="pager-info">第 {{ page }} / {{ pages }} 页 · 共 {{ total }} 条</span>
          <button class="btn" :disabled="page >= pages || loading" @click="changePage(1)">下一页</button>
        </div>
      </template>
    </section>
  </div>
</template>

<style scoped>
.admin-page { min-height: 100vh; background: #faf7f0; padding: 24px 28px 48px; max-width: 1200px; margin: 0 auto; }
.top { display: flex; align-items: flex-start; gap: 16px; margin-bottom: 20px; }
.top h1 { font-size: 20px; font-weight: 700; color: #1a2e2a; margin: 0; }
.title { display: flex; flex-direction: column; gap: 4px; }
.subtitle { margin: 0; font-size: 12px; color: #5a726d; }
.back { background: none; border: none; color: #14665b; font-size: 14px; cursor: pointer; transition: transform .15s ease; padding: 0; }
.back:hover { color: #0e4a43; }
.back:active { transform: translateX(-2px); }
.refresh-btn { margin-left: auto; }
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; border: none; border-radius: 8px; padding: 7px 14px; cursor: pointer; font-size: 13px; font-weight: 600; background: #e3e8e6; color: #1a2e2a; transition: background .2s ease, box-shadow .2s ease, transform .1s ease; }
.btn:not(.primary):hover:not(:disabled) { background: #d3dad7; }
.btn.primary { background: #14665b; color: #fff; }
.btn.primary:hover:not(:disabled) { background: #0e5249; box-shadow: 0 3px 10px rgba(20,102,91,.22); }
.btn:active:not(:disabled) { transform: scale(.97); }
.btn:disabled { opacity: .6; cursor: not-allowed; }

.denied { text-align: center; padding: 60px 20px; color: #1a2e2a; }
.denied h2 { margin: 0 0 12px; }
.denied p { color: #5a726d; margin-bottom: 24px; }

.toolbar { display: flex; gap: 10px; margin-bottom: 12px; }
.search-input { flex: 1; max-width: 360px; padding: 8px 12px; border: 1px solid #e3e8e6; border-radius: 8px; font-size: 13px; color: #1a2e2a; background: #fff; transition: border-color .15s ease, box-shadow .15s ease; }
.search-input:focus, .source-select:focus { outline: none; border-color: #14665b; box-shadow: 0 0 0 3px rgba(20,102,91,.12); }
.source-select { padding: 8px 10px; border: 1px solid #e3e8e6; border-radius: 8px; font-size: 13px; color: #1a2e2a; background: #fff; transition: border-color .15s ease, box-shadow .15s ease; }

.chips { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
.chip { border: 1px solid #e3e8e6; background: #fff; color: #5a726d; font-size: 12px; font-weight: 600; padding: 5px 12px; border-radius: 999px; cursor: pointer; transition: background .15s ease, color .15s ease, border-color .15s ease; }
.chip:hover { border-color: #14665b; color: #14665b; }
.chip.active { background: #14665b; border-color: #14665b; color: #fff; }

.table { width: 100%; border-collapse: separate; border-spacing: 0; background: #fff; border-radius: 12px; overflow: hidden; box-shadow: 0 2px 8px rgba(20,102,91,.08); }
.table th, .table td { padding: 10px 14px; border-bottom: 1px solid #f0efea; font-size: 13px; text-align: left; vertical-align: top; }
.table thead th { background: #f1f5f3; color: #5a726d; font-weight: 600; font-size: 12px; }
.table tbody tr { transition: background .15s ease; }
.table tbody tr:hover { background: #f7faf9; }
.table tbody tr:last-child td { border-bottom: none; }
.table tbody tr.past .name, .table tbody tr.past .date-cell { color: #8b9a95; }
.name-cell { max-width: 320px; }
.name { display: block; color: #1a2e2a; font-weight: 600; word-break: break-word; }
.meta { display: block; margin-top: 3px; font-size: 11px; color: #8b9a95; }
.date-cell { white-space: nowrap; font-variant-numeric: tabular-nums; color: #1a2e2a; }
.date-cell .tag { margin-left: 6px; }
.ops { white-space: nowrap; }
.link-btn { border: none; background: none; padding: 0 8px 0 0; color: #14665b; font-size: 12px; font-weight: 600; cursor: pointer; text-decoration: none; }
.link-btn:hover { text-decoration: underline; }
.link-btn.danger { color: #b04a3f; }
.link-btn:disabled { opacity: .6; cursor: not-allowed; }
.tag { display: inline-block; font-size: 11px; padding: 2px 8px; border-radius: 4px; white-space: nowrap; }
.tag.ok { background: #e0f1ec; color: #14665b; }
.tag.off { background: #f0efea; color: #5a726d; }
.tag.online { background: #e0f1ec; color: #14665b; }
.tag.pending { background: #fdf3d6; color: #8a6a12; }
.chip-divider { width: 1px; align-self: stretch; background: #e3e8e6; margin: 0 2px; }
.chip.shelf.active { background: #8a6a12; border-color: #8a6a12; }

.pager { display: flex; align-items: center; justify-content: center; gap: 14px; margin-top: 18px; }
.pager-info { font-size: 12px; color: #5a726d; font-variant-numeric: tabular-nums; }

.state { text-align: center; padding: 48px 20px; background: #fff; border-radius: 12px; box-shadow: 0 2px 8px rgba(20,102,91,.08); }
.state-ic { display: inline-flex; width: 44px; height: 44px; align-items: center; justify-content: center; border-radius: 50%; background: #e0f1ec; color: #14665b; }
.state-ic.err { background: #fbeae7; color: #b04a3f; }
.state-ic svg { width: 22px; height: 22px; }
.state-text { margin: 12px 0 6px; color: #1a2e2a; font-weight: 600; }
.state-hint { margin: 0 0 16px; font-size: 12px; color: #8b9a95; line-height: 1.7; }
.state-hint code { background: #f1f5f3; border-radius: 4px; padding: 1px 5px; font-size: 11px; }

.skeleton td { border-bottom: 1px solid #f0efea; }
.sk-line { height: 10px; border-radius: 4px; background: #eef1ef; animation: pulse 1.4s ease-in-out infinite; }
.sk-w40 { width: 40%; }
.sk-w60 { width: 60%; }
.sk-mt6 { margin-top: 6px; }
@keyframes pulse { 0%, 100% { opacity: .55; } 50% { opacity: 1; } }

/* ===== 手机适配（≤640px） ===== */
@media (max-width: 640px) {
  .admin-page { padding: 16px 14px 40px; }
  .top { flex-wrap: wrap; gap: 10px; margin-bottom: 16px; }
  .title { order: 2; flex-basis: 100%; }
  .top h1 { font-size: 18px; }
  .back { order: 1; }
  .refresh-btn { order: 3; margin-left: 0; flex: 1; }

  .toolbar { flex-wrap: wrap; }
  .toolbar .search-input { flex: 1 1 100%; max-width: none; }
  .toolbar .source-select { flex: 1; }
  .toolbar .btn { flex: 1; }

  .table thead { display: none; }
  .table, .table tbody, .table tr, .table td { display: block; width: 100%; }
  .table { background: transparent; box-shadow: none; border-radius: 0; }
  .table tbody { display: flex; flex-direction: column; gap: 10px; }
  .table tr { background: #fff; border-radius: 12px; padding: 4px 0; box-shadow: 0 2px 8px rgba(20,102,91,.08); }
  .table td { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 7px 14px; border-bottom: 1px solid #f4f1ea; font-size: 12px; }
  .table td:last-child { border-bottom: none; }
  .table td::before { content: attr(data-label); color: #5a726d; font-size: 11px; font-weight: 600; flex-shrink: 0; width: 68px; }
  .name-cell { max-width: none; }
  .name-cell .name, .name-cell .meta { text-align: right; }
  .date-cell { justify-content: space-between; }
  .pager { gap: 8px; }
  .pager .btn { flex: 1; }
  .pager-info { flex: 1 1 100%; order: -1; text-align: center; }
}
</style>
