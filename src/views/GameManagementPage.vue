<!-- 球局管理（PC 管理端，持 game:manage 权限）：全部球局列表 + 隐藏/恢复/删除 -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useAuth } from '../composables/useAuth'
import * as gameApi from '../api/game'
import { useFeedback } from '../composables/useFeedback'
import FeedbackHost from '../components/ui/FeedbackHost.vue'
import LoadingSpinner from '../components/ui/LoadingSpinner.vue'

const emit = defineEmits<{ back: [] }>()
const { isLoggedIn, has } = useAuth()
const fb = useFeedback()

const loading = ref(true)
const list = ref<gameApi.Game[]>([])
const error = ref('')
const statusFilter = ref<'all' | 0 | 1 | 2>('all')
const savingId = ref<number | null>(null)

const canAccess = computed(() => isLoggedIn.value && has('game:manage'))

/** 前端状态过滤（数据量小，不做服务端分页） */
const filtered = computed(() => {
  if (statusFilter.value === 'all') return list.value
  return list.value.filter((g) => g.status === statusFilter.value)
})

const stats = computed(() => ({
  total: list.value.length,
  open: list.value.filter((g) => g.status === 0).length,
  arranged: list.value.filter((g) => g.status === 1).length,
  finished: list.value.filter((g) => g.status === 2).length,
  hidden: list.value.filter((g) => (g.hidden ?? 0) === 1).length,
}))

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    list.value = await gameApi.listGamesForManage()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '加载失败'
  } finally {
    loading.value = false
  }
}

/** 0 报名中 1 已编排 2 已结束 */
function statusText(g: gameApi.Game): string {
  if (g.status === 0) return '报名中'
  if (g.status === 1) return '已编排'
  return '已结束'
}
function statusClass(g: gameApi.Game): string {
  if (g.status === 0) return 'open'
  if (g.status === 1) return 'arranged'
  return 'done'
}

function modeText(g: gameApi.Game): string {
  return g.mode === 1 ? '现场报名' : '预报名'
}

function timeText(g: gameApi.Game): string {
  const start = g.startTime ? g.startTime.slice(0, 5) : ''
  return start ? `${g.playDate} ${start}` : g.playDate
}

function locationText(g: gameApi.Game): string {
  if (g.courtName && g.location && g.location !== g.courtName) {
    return `${g.courtName}（${g.location}）`
  }
  return g.courtName || g.location || '—'
}

function openDetail(g: gameApi.Game): void {
  window.location.hash = `#/game/${g.id}`
}

async function toggleHidden(g: gameApi.Game): Promise<void> {
  const hidden = (g.hidden ?? 0) === 1
  savingId.value = g.id
  try {
    await (hidden ? gameApi.unhideGame(g.id) : gameApi.hideGame(g.id))
    fb.toast.success(hidden ? '已恢复显示' : '已隐藏球局')
    await load()
  } catch (e) {
    fb.toast.error(e instanceof Error ? e.message : '操作失败')
  } finally {
    savingId.value = null
  }
}

async function removeGame(g: gameApi.Game): Promise<void> {
  const ok = await fb.confirm({
    title: '删除球局',
    message: `确定删除「${g.title}」吗？该球局的所有报名记录将一并删除。`,
    confirmText: '删除',
    danger: true,
  })
  if (!ok) return
  savingId.value = g.id
  try {
    await gameApi.deleteGame(g.id)
    fb.toast.success('球局已删除')
    await load()
  } catch (e) {
    fb.toast.error(e instanceof Error ? e.message : '删除失败')
  } finally {
    savingId.value = null
  }
}

onMounted(load)
</script>

<template>
  <div class="admin-page">
    <header class="top">
      <button class="back" @click="emit('back')">← 返回官网</button>
      <h1>球局管理</h1>
      <button class="btn primary refresh-btn" :disabled="loading" @click="load">
        <LoadingSpinner v-if="loading" :size="12" light label="" />
        刷新
      </button>
    </header>

    <section v-if="!canAccess" class="denied">
      <h2>需要球局管理权限</h2>
      <p>请用持有「球局管理」权限的账号登录后再访问此页面。</p>
      <button class="btn primary" @click="emit('back')">返回</button>
    </section>

    <section v-else class="content">
      <div class="stat-row">
        <div class="stat"><strong>{{ stats.total }}</strong><span>全部</span></div>
        <div class="stat"><strong>{{ stats.open }}</strong><span>报名中</span></div>
        <div class="stat"><strong>{{ stats.arranged }}</strong><span>已编排</span></div>
        <div class="stat"><strong>{{ stats.finished }}</strong><span>已结束</span></div>
        <div class="stat"><strong>{{ stats.hidden }}</strong><span>已隐藏</span></div>
      </div>

      <div class="toolbar">
        <select v-model="statusFilter" class="limit-select">
          <option value="all">全部状态</option>
          <option :value="0">报名中</option>
          <option :value="1">已编排</option>
          <option :value="2">已结束</option>
        </select>
      </div>

      <!-- 骨架屏 -->
      <table v-if="loading" class="admin-skeleton" aria-label="球局加载中">
        <tbody>
          <tr v-for="n in 6" :key="n" class="sk-row">
            <td>
              <div class="admin-sk-line admin-sk-w40"></div>
              <div class="admin-sk-line admin-sk-w60 admin-sk-mt6"></div>
            </td>
          </tr>
        </tbody>
      </table>

      <div v-else-if="error" class="admin-state">
        <span class="admin-state-ic err">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.4v.1" />
          </svg>
        </span>
        <p class="admin-state-text">{{ error }}</p>
        <button class="btn primary" @click="load">重新加载</button>
      </div>

      <div v-else-if="filtered.length === 0" class="admin-state">
        <span class="admin-state-ic">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 6h16M4 12h16M4 18h10" />
          </svg>
        </span>
        <p class="admin-state-text">暂无球局</p>
      </div>

      <table v-else class="table">
        <thead>
          <tr>
            <th>球局</th>
            <th>状态</th>
            <th>时间</th>
            <th>地点</th>
            <th>报名</th>
            <th>发起人</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="g in filtered" :key="g.id">
            <td class="title-cell" data-label="球局">
              <span class="game-title">{{ g.title }}</span>
              <span class="sub">{{ modeText(g) }}</span>
              <span v-if="(g.hidden ?? 0) === 1" class="tag off">已隐藏</span>
            </td>
            <td data-label="状态">
              <span class="tag" :class="statusClass(g)">{{ statusText(g) }}</span>
            </td>
            <td class="time-cell" data-label="时间">{{ timeText(g) }}</td>
            <td class="sub loc-cell" data-label="地点" :title="locationText(g)">{{ locationText(g) }}</td>
            <td data-label="报名">{{ g.registeredCount }}/{{ g.maxPlayers }}</td>
            <td data-label="发起人">{{ g.creatorName || '#' + g.creatorId }}</td>
            <td class="actions" data-label="操作">
              <button class="btn sm" @click="openDetail(g)">详情</button>
              <button
                class="btn sm"
                :disabled="savingId === g.id"
                @click="toggleHidden(g)"
              >
                {{ (g.hidden ?? 0) === 1 ? '恢复显示' : '隐藏' }}
              </button>
              <button
                v-if="g.status === 0"
                class="btn sm danger"
                :disabled="savingId === g.id"
                @click="removeGame(g)"
              >
                删除
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </section>
  </div>
  <FeedbackHost />
</template>

<style scoped>
.admin-page { min-height: 100vh; background: #faf7f0; padding: 24px 28px 48px; max-width: 1200px; margin: 0 auto; }
.top { display: flex; align-items: center; gap: 16px; margin-bottom: 24px; }
.top h1 { font-size: 20px; font-weight: 700; color: #1a2e2a; margin: 0; }
.back { background: none; border: none; color: #14665b; font-size: 14px; cursor: pointer; transition: transform .15s ease; }
.back:hover { color: #0e4a43; }
.back:active { transform: translateX(-2px); }
.refresh-btn { margin-left: auto; }
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; border: none; border-radius: 8px; padding: 7px 14px; cursor: pointer; font-size: 13px; font-weight: 600; background: #e3e8e6; color: #1a2e2a; transition: background .2s ease, box-shadow .2s ease, transform .1s ease; }
.btn:not(.primary):hover:not(:disabled) { background: #d3dad7; }
.btn.primary { background: #14665b; color: #fff; }
.btn.primary:hover:not(:disabled) { background: #0e5249; box-shadow: 0 3px 10px rgba(20,102,91,.22); }
.btn:active:not(:disabled) { transform: scale(.97); }
.btn:disabled { opacity: .6; cursor: not-allowed; }
.btn.sm { padding: 5px 10px; font-size: 12px; }
.btn.danger { background: #f3e3e3; color: #a0522d; }
.btn.danger:hover:not(:disabled) { background: #ecd4d4; }

.denied { text-align: center; padding: 60px 20px; color: #1a2e2a; }
.denied h2 { margin: 0 0 12px; }
.denied p { color: #5a726d; margin-bottom: 24px; }

.stat-row { display: flex; gap: 12px; margin-bottom: 14px; flex-wrap: wrap; }
.stat { flex: 1; min-width: 88px; background: #fff; border-radius: 12px; padding: 12px 16px; box-shadow: 0 2px 8px rgba(20,102,91,.08); display: flex; flex-direction: column; gap: 2px; }
.stat strong { font-size: 20px; color: #14665b; font-variant-numeric: tabular-nums; }
.stat span { font-size: 12px; color: #5a726d; }

.toolbar { display: flex; gap: 10px; margin-bottom: 14px; }
.limit-select { padding: 8px 10px; border: 1px solid #e3e8e6; border-radius: 8px; font-size: 13px; color: #1a2e2a; background: #fff; transition: border-color .15s ease, box-shadow .15s ease; }
.limit-select:focus { outline: none; border-color: #14665b; box-shadow: 0 0 0 3px rgba(20,102,91,.12); }

.table { width: 100%; border-collapse: separate; border-spacing: 0; background: #fff; border-radius: 12px; overflow: hidden; box-shadow: 0 2px 8px rgba(20,102,91,.08); }
.table th, .table td { padding: 10px 14px; border-bottom: 1px solid #f0efea; font-size: 13px; text-align: left; vertical-align: middle; }
.table thead th { background: #f1f5f3; color: #5a726d; font-weight: 600; font-size: 12px; }
.table tbody tr { transition: background .15s ease; }
.table tbody tr:hover { background: #f7faf9; }
.table tbody tr:last-child td { border-bottom: none; }

.title-cell { min-width: 200px; }
.game-title { display: block; font-weight: 600; color: #1a2e2a; }
.title-cell .sub { display: block; margin-top: 2px; }
.time-cell { font-variant-numeric: tabular-nums; color: #1a2e2a; white-space: nowrap; }
.loc-cell { max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sub { color: #5a726d; font-size: 12px; }
.tag { display: inline-block; font-size: 11px; padding: 2px 8px; border-radius: 4px; white-space: nowrap; }
.tag.open { background: #e0f1ec; color: #14665b; }
.tag.arranged { background: #fdf6dc; color: #8a6d1a; }
.tag.done { background: #f0efea; color: #5a726d; }
.tag.off { background: #f3e3e3; color: #a0522d; margin-top: 4px; }
.actions { display: flex; gap: 6px; flex-wrap: wrap; flex-direction: column;}

/* ===== 手机适配（≤640px） ===== */
@media (max-width: 640px) {
  .admin-page { padding: 16px 14px 40px; }
  .top { flex-wrap: wrap; gap: 10px; margin-bottom: 16px; }
  .top h1 { font-size: 18px; order: 2; flex-basis: 100%; }
  .back { order: 1; }
  .refresh-btn { order: 3; margin-left: 0; flex: 1; }

  .stat-row { gap: 8px; }
  .stat { min-width: calc(33% - 6px); padding: 10px 12px; }
  .stat strong { font-size: 16px; }

  .table thead { display: none; }
  .table, .table tbody, .table tr, .table td { display: block; width: 100%; }
  .table { background: transparent; box-shadow: none; border-radius: 0; }
  .table tbody { display: flex; flex-direction: column; gap: 10px; }
  .table tr {
    background: #fff; border-radius: 12px; padding: 4px 0;
    box-shadow: 0 2px 8px rgba(20,102,91,.08);
  }
  .table td {
    display: flex; align-items: flex-start; justify-content: space-between;
    gap: 12px; padding: 7px 14px; border-bottom: 1px solid #f4f1ea;
    font-size: 12px;
  }
  .table td:last-child { border-bottom: none; }
  .table td::before {
    content: attr(data-label);
    color: #5a726d; font-size: 11px; font-weight: 600; flex-shrink: 0;
    width: 48px;
  }
  .table td.title-cell { display: block; }
  .table td.title-cell::before { display: none; }
  .table td.actions { justify-content: flex-end; }
  .table td.actions::before { display: none; }
}
</style>
