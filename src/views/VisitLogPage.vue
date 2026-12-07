<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useAuth } from '../composables/useAuth'
import * as visitLogApi from '../api/visitLog'
import LoadingSpinner from '../components/ui/LoadingSpinner.vue'

const emit = defineEmits<{ back: [] }>()
const { isLoggedIn, has } = useAuth()

const loading = ref(true)
const list = ref<visitLogApi.VisitLog[]>([])
const error = ref('')
const ipFilter = ref('')
const limit = ref(100)

const canAccess = computed(() => isLoggedIn.value && has('log:view'))

async function load(): Promise<void> {
  loading.value = true; error.value = ''
  try { list.value = await visitLogApi.listVisitLogs(ipFilter.value, limit.value) }
  catch (e) { error.value = e instanceof Error ? e.message : '加载失败' }
  finally { loading.value = false }
}

function handleSearch(): void {
  load()
}

function clearFilter(): void {
  ipFilter.value = ''
  load()
}

/** 2026-10-13T12:34:56 → 2026-10-13 12:34:56 */
function formatTime(iso: string): string {
  if (!iso) return '—'
  return iso.replace('T', ' ').slice(0, 19)
}

/** UA 太长了，截断展示，完整内容放 title */
function truncate(s: string, max: number): string {
  if (!s) return '—'
  return s.length > max ? s.slice(0, max) + '…' : s
}

onMounted(load)
</script>

<template>
  <div class="admin-page">
    <header class="top">
      <button class="back" @click="emit('back')">← 返回官网</button>
      <h1>访问日志</h1>
      <button class="btn primary refresh-btn" :disabled="loading" @click="load">
        <LoadingSpinner v-if="loading" :size="12" light label="" />
        刷新
      </button>
    </header>

    <section v-if="!canAccess" class="denied">
      <h2>需要管理员权限</h2>
      <p>请用管理员账号登录后再访问此页面。</p>
      <button class="btn primary" @click="emit('back')">返回</button>
    </section>

    <section v-else class="content">
      <div class="toolbar">
        <input
          v-model="ipFilter"
          class="ip-input"
          placeholder="按 IP 精确过滤，如 112.10.20.30"
          @keyup.enter="handleSearch"
        />
        <select v-model.number="limit" class="limit-select" @change="load">
          <option :value="50">最近 50 条</option>
          <option :value="100">最近 100 条</option>
          <option :value="200">最近 200 条</option>
          <option :value="500">最近 500 条</option>
        </select>
        <button class="btn primary" :disabled="loading" @click="handleSearch">
          <LoadingSpinner v-if="loading" :size="12" light label="" />
          查询
        </button>
        <button v-if="ipFilter" class="btn" :disabled="loading" @click="clearFilter">清除</button>
      </div>

      <!-- 骨架屏 -->
      <table v-if="loading" class="admin-skeleton" aria-label="访问日志加载中">
        <tbody>
          <tr v-for="n in 8" :key="n" class="sk-row">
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

      <div v-else-if="list.length === 0" class="admin-state">
        <span class="admin-state-ic">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 6h16M4 12h16M4 18h10" />
          </svg>
        </span>
        <p class="admin-state-text">暂无访问记录</p>
      </div>

      <table v-else class="table">
        <thead>
          <tr>
            <th>时间</th>
            <th>IP</th>
            <th>用户</th>
            <th>路径</th>
            <th>来源页</th>
            <th>UA</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="v in list" :key="v.id">
            <td class="time-cell" data-label="时间">{{ formatTime(v.createTime) }}</td>
            <td class="ip-cell" data-label="IP">{{ v.ip || '—' }}</td>
            <td data-label="用户">
              <span v-if="v.userId" class="tag ok">{{ v.userName || ('#' + v.userId) }}</span>
              <span v-else class="tag off">游客</span>
            </td>
            <td class="sub path-cell" data-label="路径" :title="v.path">{{ v.method }} {{ truncate(v.path, 42) }}</td>
            <td class="sub" data-label="来源页" :title="v.referer">{{ truncate(v.referer, 30) }}</td>
            <td class="sub" data-label="UA" :title="v.userAgent">{{ truncate(v.userAgent, 40) }}</td>
          </tr>
        </tbody>
      </table>
    </section>
  </div>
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

.denied { text-align: center; padding: 60px 20px; color: #1a2e2a; }
.denied h2 { margin: 0 0 12px; }
.denied p { color: #5a726d; margin-bottom: 24px; }

.toolbar { display: flex; gap: 10px; margin-bottom: 14px; padding: 12px; background: #fff; border-radius: 12px; box-shadow: 0 2px 8px rgba(20,102,91,.06); flex-wrap: wrap; }
.table tbody tr:hover { background: #f7faf9; }
.ip-cell { background: #eef6f3; padding: 2px 8px; border-radius: 6px; }
.ip-input { flex: 1; max-width: 320px; padding: 8px 12px; border: 1px solid #e3e8e6; border-radius: 8px; font-size: 13px; color: #1a2e2a; background: #fff; transition: border-color .15s ease, box-shadow .15s ease; }
.ip-input:focus { outline: none; border-color: #14665b; box-shadow: 0 0 0 3px rgba(20,102,91,.12); }
.limit-select { padding: 8px 10px; border: 1px solid #e3e8e6; border-radius: 8px; font-size: 13px; color: #1a2e2a; background: #fff; transition: border-color .15s ease, box-shadow .15s ease; }
.limit-select:focus { outline: none; border-color: #14665b; box-shadow: 0 0 0 3px rgba(20,102,91,.12); }

.table { width: 100%; border-collapse: separate; border-spacing: 0; background: #fff; border-radius: 12px; overflow: hidden; box-shadow: 0 2px 8px rgba(20,102,91,.08); }
.table th, .table td { padding: 10px 14px; border-bottom: 1px solid #f0efea; font-size: 13px; text-align: left; }
.table thead th { background: #f1f5f3; color: #5a726d; font-weight: 600; font-size: 12px; }
.table tbody tr { transition: background .15s ease; }
.table tbody tr:hover { background: #f7faf9; }
.table tbody tr:last-child td { border-bottom: none; }
.time-cell { font-variant-numeric: tabular-nums; color: #1a2e2a; white-space: nowrap; }
.ip-cell { font-weight: 600; color: #1a2e2a; white-space: nowrap; }
.path-cell { font-family: ui-monospace, monospace; }
.sub { color: #5a726d; font-size: 12px; }
.tag { font-size: 11px; padding: 2px 8px; border-radius: 4px; white-space: nowrap; }
.tag.ok { background: #e0f1ec; color: #14665b; }
.tag.off { background: #f0efea; color: #5a726d; }
/* ===== 手机适配（≤640px） ===== */
@media (max-width: 640px) {
  .admin-page { padding: 16px 14px 40px; }
  .top { flex-wrap: wrap; gap: 10px; margin-bottom: 16px; }
  .top h1 { font-size: 18px; order: 2; flex-basis: 100%; }
  .back { order: 1; }
  .refresh-btn { order: 3; margin-left: 0; flex: 1; }

  .toolbar { flex-wrap: wrap; }
  .toolbar .ip-input { flex: 1 1 100%; max-width: none; }
  .toolbar .limit-select { flex: 1; }
  .toolbar .btn { flex: 1; }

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
  .table td.path-cell { font-family: ui-monospace, monospace; word-break: break-all; }
  .table td .sub { color: #1a2e2a; }
  .table td.empty { display: block; text-align: center; padding: 32px 16px; }
  .table td.empty::before { display: none; }
}
</style>
