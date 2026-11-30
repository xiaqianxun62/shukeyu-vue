<!-- 数据看板设置：指标卡显隐 + ELO 分布自定义分段（如 =1200 单独统计），数据落库 -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useAuth } from '../composables/useAuth'
import { useFeedback } from '../composables/useFeedback'
import FeedbackHost from '../components/ui/FeedbackHost.vue'
import {
  getDashboardConfig,
  updateDashboardConfig,
  type DashboardConfig,
  type DashboardBucket,
} from '../api/dashboardConfig'
import LoadingSpinner from '../components/ui/LoadingSpinner.vue'

const emit = defineEmits<{ back: [] }>()
const { isLoggedIn, has } = useAuth()
const fb = useFeedback()

const canAccess = computed(() => isLoggedIn.value && has('settings:manage'))
const loading = ref(true)
const saving = ref(false)
const error = ref('')
const form = ref<DashboardConfig>({
  showUsers: true, showGames: true, showMatches: true,
  showRegistrations: true, showLast7: true, showRating: true,
  buckets: [],
})

const toggles = computed(() => [
  { key: 'showUsers' as const, label: '注册球友', desc: '总量指标卡' },
  { key: 'showGames' as const, label: '累计球局', desc: '总量指标卡' },
  { key: 'showMatches' as const, label: '累计对局', desc: '总量指标卡' },
  { key: 'showRegistrations' as const, label: '报名人次', desc: '总量指标卡' },
  { key: 'showLast7' as const, label: '近 7 日场次', desc: '柱状图' },
  { key: 'showRating' as const, label: 'ELO 分布', desc: '分段条形图' },
])

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    form.value = await getDashboardConfig()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '加载失败'
  } finally {
    loading.value = false
  }
}

function addBucket(): void {
  form.value.buckets.push({ id: 0, label: '', minRating: null, maxRating: null })
}

function removeBucket(i: number): void {
  form.value.buckets.splice(i, 1)
}

function moveBucket(i: number, delta: number): void {
  const j = i + delta
  if (j < 0 || j >= form.value.buckets.length) return
  const copy = [...form.value.buckets]
  ;[copy[i], copy[j]] = [copy[j], copy[i]]
  form.value.buckets = copy
}

/** 快速预设：=1200 单独一段 */
function presetEqual1200(): void {
  form.value.buckets = [
    { id: 0, label: '<1200', minRating: null, maxRating: 1199 },
    { id: 0, label: '=1200', minRating: 1200, maxRating: 1200 },
    { id: 0, label: '>1200', minRating: 1201, maxRating: null },
  ]
  fb.toast.info('已填入「<1200 / =1200 / >1200」预设，可继续编辑后保存')
}

async function save(): Promise<void> {
  if (form.value.buckets.some((b) => !b.label.trim())) {
    fb.toast.error('分段标签不能为空')
    return
  }
  if (form.value.buckets.some((b) => b.minRating != null && b.maxRating != null && b.minRating > b.maxRating)) {
    fb.toast.error('分段下限不能大于上限')
    return
  }
  saving.value = true
  try {
    const saved = await updateDashboardConfig({
      showUsers: form.value.showUsers,
      showGames: form.value.showGames,
      showMatches: form.value.showMatches,
      showRegistrations: form.value.showRegistrations,
      showLast7: form.value.showLast7,
      showRating: form.value.showRating,
      buckets: form.value.buckets.map((b: DashboardBucket) => ({
        label: b.label.trim(),
        minRating: b.minRating,
        maxRating: b.maxRating,
      })),
    })
    form.value = saved
    fb.toast.success('看板配置已保存')
  } catch (e) {
    fb.toast.error(e instanceof Error ? e.message : '保存失败')
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="admin-page">
    <header class="top">
      <button class="back" @click="emit('back')">← 返回官网</button>
      <h1>数据看板设置</h1>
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
      <div v-if="error" class="admin-state">
        <span class="admin-state-ic err">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.4v.1" />
          </svg>
        </span>
        <p class="admin-state-text">{{ error }}</p>
        <button class="btn primary" @click="load">重新加载</button>
      </div>

      <template v-else>
        <div class="card">
          <h2>指标卡与图表显隐</h2>
          <div class="toggle-grid">
            <label v-for="t in toggles" :key="t.key" class="toggle-row">
              <input v-model="form[t.key]" type="checkbox" />
              <span><strong>{{ t.label }}</strong><small>{{ t.desc }}</small></span>
            </label>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <div>
              <h2>ELO 分布分段</h2>
              <p>下限/上限均含端点；填相同值即精确匹配（如 1200 和 1200 表示「=1200」）。留空表示无边界。</p>
            </div>
            <button class="btn sm" @click="presetEqual1200">=1200 预设</button>
          </div>

          <div class="bucket-list">
            <div v-for="(b, i) in form.buckets" :key="i" class="bucket-row">
              <span class="row-no">{{ i + 1 }}</span>
              <input v-model="b.label" class="label-input" placeholder="标签，如 =1200" />
              <input v-model.number="b.minRating" type="number" class="num-input" placeholder="下限" />
              <span class="sep">—</span>
              <input v-model.number="b.maxRating" type="number" class="num-input" placeholder="上限" />
              <button class="btn sm" :disabled="i === 0" title="上移" @click="moveBucket(i, -1)">↑</button>
              <button class="btn sm" :disabled="i === form.buckets.length - 1" title="下移" @click="moveBucket(i, 1)">↓</button>
              <button class="btn sm danger" title="删除" @click="removeBucket(i)">×</button>
            </div>
          </div>
          <button class="btn" @click="addBucket">+ 新增分段</button>
        </div>

        <div class="save-row">
          <button class="btn primary" :disabled="saving || loading" @click="save">
            <LoadingSpinner v-if="saving" :size="12" light label="" />
            保存
          </button>
        </div>
      </template>
    </section>
  </div>
  <FeedbackHost />
</template>

<style scoped>
.admin-page { min-height: 100vh; background: #faf7f0; padding: 24px 28px 48px; max-width: 900px; margin: 0 auto; }
.top { display: flex; align-items: center; gap: 16px; margin-bottom: 24px; }
.top h1 { font-size: 20px; font-weight: 700; color: #1a2e2a; margin: 0; }
.back { background: none; border: none; color: #14665b; font-size: 14px; cursor: pointer; }
.back:hover { color: #0e4a43; }
.refresh-btn { margin-left: auto; }
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; border: none; border-radius: 8px; padding: 7px 14px; cursor: pointer; font-size: 13px; font-weight: 600; background: #e3e8e6; color: #1a2e2a; font-family: inherit; transition: background .2s ease, transform .1s ease; }
.btn:hover:not(:disabled) { background: #d3dad7; }
.btn.primary { background: #14665b; color: #fff; }
.btn.primary:hover:not(:disabled) { background: #0e5249; }
.btn.sm { padding: 5px 9px; font-size: 12px; }
.btn.danger { background: #f3e3e3; color: #a0522d; }
.btn:disabled { opacity: .5; cursor: not-allowed; }

.denied { text-align: center; padding: 60px 20px; color: #1a2e2a; }
.denied h2 { margin: 0 0 12px; }
.denied p { color: #5a726d; margin-bottom: 24px; }

.card { background: #fff; border-radius: 12px; padding: 20px; margin-bottom: 16px; box-shadow: 0 2px 8px rgba(20,102,91,.08); }
.card h2 { margin: 0 0 4px; font-size: 16px; color: #1a2e2a; }
.card p { margin: 0 0 14px; font-size: 12px; color: #5a726d; line-height: 1.6; }
.card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }

.toggle-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 12px; }
.toggle-row { display: flex; align-items: flex-start; gap: 8px; padding: 10px 12px; border-radius: 10px; background: #f1f5f3; cursor: pointer; }
.toggle-row input { width: 15px; height: 15px; margin-top: 2px; accent-color: #14665b; }
.toggle-row strong { display: block; font-size: 13px; color: #1a2e2a; }
.toggle-row small { display: block; font-size: 11px; color: #5a726d; }

.bucket-list { display: flex; flex-direction: column; gap: 8px; margin-bottom: 12px; }
.bucket-row { display: flex; align-items: center; gap: 8px; }
.row-no { width: 20px; text-align: center; font-size: 12px; color: #5a726d; flex-shrink: 0; }
.label-input { flex: 1; min-width: 90px; padding: 7px 10px; border: 1px solid #e3e8e6; border-radius: 8px; font-size: 13px; font-family: inherit; }
.num-input { width: 90px; padding: 7px 10px; border: 1px solid #e3e8e6; border-radius: 8px; font-size: 13px; font-family: inherit; }
.label-input:focus, .num-input:focus { outline: none; border-color: #14665b; box-shadow: 0 0 0 3px rgba(20,102,91,.12); }
.sep { color: #5a726d; font-size: 12px; }

.save-row { display: flex; justify-content: flex-end; }

@media (max-width: 640px) {
  .admin-page { padding: 16px 14px 40px; }
  .top { flex-wrap: wrap; gap: 10px; }
  .top h1 { order: 2; flex-basis: 100%; }
  .back { order: 1; }
  .refresh-btn { order: 3; margin-left: 0; flex: 1; }
  .toggle-grid { grid-template-columns: 1fr 1fr; }
  .bucket-row { flex-wrap: wrap; }
  .label-input { flex: 1 1 100%; }
}
</style>
