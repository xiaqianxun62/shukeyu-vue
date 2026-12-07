<!-- 会费与账单：我的账单（所有会员）+ 会费方案 / 欠费名单 / 球局分摊（fee:manage） -->
<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useAuth } from '../composables/useAuth'
import * as feeApi from '../api/fee'

const emit = defineEmits<{ back: [] }>()
const { isLoggedIn, has } = useAuth()

const canManage = computed(() => isLoggedIn.value && has('fee:manage'))

type Tab = 'mine' | 'plans' | 'records' | 'split'
const tab = ref<Tab>('mine')

const loading = ref(false)
const error = ref('')

const mine = ref<feeApi.FeeRecordItem[]>([])
const plans = ref<feeApi.FeePlan[]>([])
const records = ref<feeApi.FeeRecordItem[]>([])
const summary = ref<feeApi.FeeSummary | null>(null)

const filterStatus = ref<'' | '0' | '1'>('0')
const filterCategory = ref<'' | feeApi.FeeCategory>('')
const keyword = ref('')

/* 方案弹窗 */
const planModal = ref(false)
const editingPlanId = ref<number | null>(null)
const savingPlan = ref(false)
const planForm = ref<feeApi.FeePlanForm>({
  name: '',
  amount: 60,
  periodStart: '',
  periodEnd: '',
  remark: '',
  enabled: 1,
})

/* 收款弹窗 */
const paying = ref<feeApi.FeeRecordItem | null>(null)
const payMethod = ref('转账')
const payingSaving = ref(false)

/* 球局分摊 */
const splitGameId = ref<number | null>(null)
const splitAmount = ref<number | null>(null)
const splitRemark = ref('')
const splitting = ref(false)

const unpaidTotal = computed(() =>
  mine.value.filter((r) => r.status === 0).reduce((sum, r) => sum + Number(r.amount), 0),
)

async function loadMine(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    mine.value = await feeApi.fetchMine()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '加载失败'
  } finally {
    loading.value = false
  }
}

async function loadPlans(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    plans.value = await feeApi.fetchPlans()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '加载失败'
  } finally {
    loading.value = false
  }
}

async function loadRecords(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [rows, sum] = await Promise.all([
      feeApi.fetchRecords({
        status: filterStatus.value === '' ? undefined : Number(filterStatus.value),
        category: filterCategory.value || undefined,
        keyword: keyword.value.trim() || undefined,
      }),
      feeApi.fetchSummary(),
    ])
    records.value = rows
    summary.value = sum
  } catch (e) {
    error.value = e instanceof Error ? e.message : '加载失败'
  } finally {
    loading.value = false
  }
}

function reload(): void {
  if (tab.value === 'mine') void loadMine()
  else if (tab.value === 'plans') void loadPlans()
  else if (tab.value === 'records') void loadRecords()
}

watch(tab, () => reload())

/* ---------- 方案 ---------- */

function openCreatePlan(): void {
  editingPlanId.value = null
  const today = new Date()
  const start = today.toISOString().slice(0, 10)
  const end = new Date(today.getFullYear(), today.getMonth() + 6, today.getDate()).toISOString().slice(0, 10)
  planForm.value = { name: '', amount: 60, periodStart: start, periodEnd: end, remark: '', enabled: 1 }
  planModal.value = true
}

function openEditPlan(p: feeApi.FeePlan): void {
  editingPlanId.value = p.id
  planForm.value = {
    name: p.name,
    amount: Number(p.amount),
    periodStart: p.periodStart,
    periodEnd: p.periodEnd,
    remark: p.remark || '',
    enabled: p.enabled,
  }
  planModal.value = true
}

async function savePlan(): Promise<void> {
  if (!planForm.value.name.trim()) {
    alert('请填写会费名称')
    return
  }
  if (!planForm.value.periodStart || !planForm.value.periodEnd) {
    alert('请选择会费周期')
    return
  }
  savingPlan.value = true
  try {
    if (editingPlanId.value) await feeApi.updatePlan(editingPlanId.value, planForm.value)
    else await feeApi.createPlan(planForm.value)
    planModal.value = false
    await loadPlans()
  } catch (e) {
    alert(e instanceof Error ? e.message : '保存失败')
  } finally {
    savingPlan.value = false
  }
}

async function runBills(p: feeApi.FeePlan): Promise<void> {
  if (!confirm(`按「${p.name}」给在册会员各生成一张 ${feeApi.money(p.amount)} 的账单？\n已生成过的会自动跳过。`)) return
  try {
    const run = await feeApi.generateBills(p.id)
    alert(
      `已生成 ${run.created} 张账单` +
      (run.skipped ? `，跳过已有 ${run.skipped} 张` : '') +
      (run.fallbackAllMembers ? '\n（没有已认证会员，已按全部用户出单）' : ''),
    )
    await loadPlans()
  } catch (e) {
    alert(e instanceof Error ? e.message : '生成失败')
  }
}

async function removePlan(p: feeApi.FeePlan): Promise<void> {
  if (!confirm(`删除会费方案「${p.name}」？已生成账单的方案不能删除，只能停用。`)) return
  try {
    await feeApi.deletePlan(p.id)
    await loadPlans()
  } catch (e) {
    alert(e instanceof Error ? e.message : '删除失败')
  }
}

async function togglePlan(p: feeApi.FeePlan): Promise<void> {
  try {
    await feeApi.updatePlan(p.id, {
      name: p.name,
      amount: Number(p.amount),
      periodStart: p.periodStart,
      periodEnd: p.periodEnd,
      remark: p.remark || undefined,
      enabled: p.enabled === 1 ? 0 : 1,
    })
    await loadPlans()
  } catch (e) {
    alert(e instanceof Error ? e.message : '操作失败')
  }
}

/* ---------- 收款 ---------- */

function openPay(record: feeApi.FeeRecordItem): void {
  paying.value = record
  payMethod.value = '转账'
}

async function submitPay(): Promise<void> {
  if (!paying.value) return
  payingSaving.value = true
  try {
    await feeApi.payRecord(paying.value.id, payMethod.value)
    paying.value = null
    await loadRecords()
  } catch (e) {
    alert(e instanceof Error ? e.message : '确认失败')
  } finally {
    payingSaving.value = false
  }
}

async function unpay(record: feeApi.FeeRecordItem): Promise<void> {
  if (!confirm(`撤销「${record.title}」的收款？账单会回到未缴状态。`)) return
  try {
    await feeApi.unpayRecord(record.id)
    await loadRecords()
  } catch (e) {
    alert(e instanceof Error ? e.message : '撤销失败')
  }
}

async function voidOne(record: feeApi.FeeRecordItem): Promise<void> {
  if (!confirm(`作废「${record.userName || record.userId}」的这张账单？作废后不再计入欠费。`)) return
  try {
    await feeApi.voidRecord(record.id)
    await loadRecords()
  } catch (e) {
    alert(e instanceof Error ? e.message : '作废失败')
  }
}

/* ---------- 分摊 ---------- */

async function submitSplit(): Promise<void> {
  if (!splitGameId.value || !splitAmount.value) {
    alert('请填写球局 ID 与本场总费用')
    return
  }
  splitting.value = true
  try {
    const run = await feeApi.splitGame(splitGameId.value, splitAmount.value, splitRemark.value.trim() || undefined)
    alert(`已按报名人数生成 ${run.created} 张分摊账单`)
    splitGameId.value = null
    splitAmount.value = null
    splitRemark.value = ''
    tab.value = 'records'
  } catch (e) {
    alert(e instanceof Error ? e.message : '分摊失败')
  } finally {
    splitting.value = false
  }
}

function statusText(status: number): string {
  return status === 1 ? '已缴' : '未缴'
}

onMounted(() => {
  if (isLoggedIn.value) void loadMine()
})
</script>

<template>
  <div class="fee-page">
    <header class="top">
      <button class="back" @click="emit('back')">← 返回官网</button>
      <h1>会费与账单</h1>
      <div v-if="canManage" class="tabs">
        <button :class="['tab', tab === 'mine' && 'active']" @click="tab = 'mine'">我的账单</button>
        <button :class="['tab', tab === 'plans' && 'active']" @click="tab = 'plans'">会费方案</button>
        <button :class="['tab', tab === 'records' && 'active']" @click="tab = 'records'">账单与欠费</button>
        <button :class="['tab', tab === 'split' && 'active']" @click="tab = 'split'">球局分摊</button>
      </div>
    </header>

    <section v-if="!isLoggedIn" class="hint-card">
      <h2>登录后查看账单</h2>
      <p>会费与活动分摊都记在账号上，登录后能看到自己该交什么。</p>
      <button class="btn primary" @click="emit('back')">返回并登录</button>
    </section>

    <template v-else>
      <div v-if="loading" class="loading">加载中…</div>
      <div v-else-if="error" class="error">{{ error }}</div>

      <!-- 我的账单 -->
      <template v-else-if="tab === 'mine'">
        <div class="summary-bar">
          <div class="sum-item">
            <span class="sum-label">待缴合计</span>
            <span :class="['sum-value', unpaidTotal > 0 && 'warn']">{{ feeApi.money(unpaidTotal) }}</span>
          </div>
          <div class="sum-item">
            <span class="sum-label">账单单数</span>
            <span class="sum-value">{{ mine.length }}</span>
          </div>
          <p class="sum-tip">会费与球局分摊由社长确认收款，钱走线下转账或现金，系统只记账。</p>
        </div>
        <div v-if="mine.length === 0" class="loading">还没有账单</div>
        <div v-for="r in mine" :key="r.id" class="bill-card">
          <div>
            <div class="bill-title">{{ r.title }}</div>
            <div class="bill-sub">
              {{ r.category === 'DUES' ? '会费' : '球局分摊' }}
              <span v-if="r.paidTime"> · {{ r.paidTime.slice(0, 10) }} {{ r.paidMethod || '' }}</span>
            </div>
          </div>
          <div class="bill-right">
            <span class="bill-amount">{{ feeApi.money(r.amount) }}</span>
            <span :class="['tag', r.status === 1 ? 'ok' : 'warn']">{{ statusText(r.status) }}</span>
          </div>
        </div>
      </template>

      <!-- 会费方案 -->
      <template v-else-if="tab === 'plans'">
        <div class="toolbar">
          <button class="btn primary" @click="openCreatePlan">+ 新增会费方案</button>
        </div>
        <div v-if="plans.length === 0" class="loading">还没有会费方案</div>
        <div v-for="p in plans" :key="p.id" class="plan-card">
          <div class="plan-main">
            <div class="plan-name">
              {{ p.name }}
              <span v-if="!p.enabled" class="tag off">已停用</span>
            </div>
            <div class="plan-sub">
              每人 {{ feeApi.money(p.amount) }} · {{ p.periodStart }} 至 {{ p.periodEnd }}
              <span v-if="p.remark"> · {{ p.remark }}</span>
            </div>
            <div class="progress">
              <div class="progress-bar" :style="{ width: p.totalCount ? `${(p.paidCount / p.totalCount) * 100}%` : '0%' }"></div>
            </div>
            <div class="plan-sub">
              已缴 {{ p.paidCount }}/{{ p.totalCount }} 人 · 已收 {{ feeApi.money(p.paidAmount) }}
              <span v-if="p.unpaidCount > 0" class="unpaid"> · 欠 {{ feeApi.money(p.unpaidAmount) }}</span>
            </div>
          </div>
          <div class="plan-actions">
            <button class="btn primary" @click="runBills(p)">生成账单</button>
            <button class="btn" @click="openEditPlan(p)">编辑</button>
            <button class="btn" :class="p.enabled ? 'warn' : 'primary'" @click="togglePlan(p)">
              {{ p.enabled ? '停用' : '启用' }}
            </button>
            <button class="btn danger" :disabled="p.totalCount > 0" :title="p.totalCount > 0 ? '已生成账单，请改用停用' : '删除'" @click="removePlan(p)">
              删除
            </button>
          </div>
        </div>
      </template>

      <!-- 账单与欠费 -->
      <template v-else-if="tab === 'records'">
        <div v-if="summary" class="summary-bar">
          <div class="sum-item"><span class="sum-label">未收合计</span><span class="sum-value warn">{{ feeApi.money(summary.unpaidAmount) }}</span></div>
          <div class="sum-item"><span class="sum-label">已收合计</span><span class="sum-value ok">{{ feeApi.money(summary.paidAmount) }}</span></div>
          <div class="sum-item"><span class="sum-label">欠费账单</span><span class="sum-value">{{ summary.unpaidCount }}</span></div>
          <div class="sum-item"><span class="sum-label">在册会员</span><span class="sum-value">{{ summary.memberCount }}</span></div>
        </div>
        <div v-if="summary && summary.debtors.length" class="debtors">
          <span class="debtors-label">欠费最多：</span>
          <span v-for="d in summary.debtors" :key="d.userId" class="debtor">
            {{ d.userName || `会员${d.userId}` }} {{ feeApi.money(d.amount) }}
          </span>
        </div>

        <div class="toolbar filters">
          <select v-model="filterStatus" @change="loadRecords">
            <option value="0">未缴</option>
            <option value="1">已缴</option>
            <option value="">全部</option>
          </select>
          <select v-model="filterCategory" @change="loadRecords">
            <option value="">全部类型</option>
            <option value="DUES">会费</option>
            <option value="GAME">球局分摊</option>
          </select>
          <input v-model="keyword" placeholder="按账单标题搜索" @keyup.enter="loadRecords" />
          <button class="btn" @click="loadRecords">查询</button>
        </div>

        <div v-if="records.length === 0" class="loading">没有符合条件的账单</div>
        <table v-else class="table">
          <thead>
            <tr>
              <th>应缴人</th>
              <th>账单</th>
              <th>类型</th>
              <th>金额</th>
              <th>状态</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in records" :key="r.id">
              <td data-label="应缴人">{{ r.userName || `会员${r.userId}` }}</td>
              <td data-label="账单">{{ r.title }}</td>
              <td class="sub" data-label="类型">{{ r.category === 'DUES' ? '会费' : '球局分摊' }}</td>
              <td data-label="金额">{{ feeApi.money(r.amount) }}</td>
              <td data-label="状态">
                <span :class="['tag', r.status === 1 ? 'ok' : 'warn']">{{ statusText(r.status) }}</span>
                <span v-if="r.paidMethod" class="sub"> · {{ r.paidMethod }}</span>
              </td>
              <td class="actions">
                <button v-if="r.status === 0" class="btn primary" @click="openPay(r)">确认收款</button>
                <template v-else>
                  <button class="btn" @click="unpay(r)">撤销收款</button>
                </template>
                <button class="btn danger" @click="voidOne(r)">作废</button>
              </td>
            </tr>
          </tbody>
        </table>
      </template>

      <!-- 球局分摊 -->
      <template v-else>
        <div class="split-card">
          <h2>按球局生成 AA 分摊</h2>
          <p class="split-tip">
            总额按该球局的有效报名人数均摊到分，除不尽的零头按顺序补给前几位；
            同一个球局只能生成一次，需要重算请先作废原账单。
          </p>
          <div class="split-form">
            <label class="field">
              <span>球局 ID</span>
              <input type="number" min="1" v-model.number="splitGameId" placeholder="在球局详情页地址里能看到" />
            </label>
            <label class="field">
              <span>本场总费用（元）</span>
              <input type="number" min="0.01" step="0.01" v-model.number="splitAmount" placeholder="例如 120" />
            </label>
            <label class="field grow">
              <span>备注（选填）</span>
              <input v-model="splitRemark" maxlength="100" placeholder="例如：2 小时场地费" />
            </label>
          </div>
          <button class="btn primary" :disabled="splitting" @click="submitSplit">
            {{ splitting ? '生成中…' : '生成分摊账单' }}
          </button>
        </div>
      </template>
    </template>

    <!-- 方案弹窗 -->
    <div v-if="planModal" class="mask" @click.self="planModal = false">
      <div class="modal">
        <div class="modal-head">
          <h3>{{ editingPlanId ? '编辑会费方案' : '新增会费方案' }}</h3>
          <button class="close" @click="planModal = false">×</button>
        </div>
        <div class="form">
          <label class="field">
            <span>名称 *</span>
            <input v-model="planForm.name" maxlength="64" placeholder="例如：2027 春季会费" />
          </label>
          <div class="row">
            <label class="field half">
              <span>每人金额（元）*</span>
              <input type="number" min="0.01" step="0.01" v-model.number="planForm.amount" />
            </label>
            <label class="field half">
              <span>状态</span>
              <select v-model.number="planForm.enabled">
                <option :value="1">启用</option>
                <option :value="0">停用</option>
              </select>
            </label>
          </div>
          <div class="row">
            <label class="field half">
              <span>周期开始 *</span>
              <input type="date" v-model="planForm.periodStart" />
            </label>
            <label class="field half">
              <span>周期结束 *</span>
              <input type="date" v-model="planForm.periodEnd" />
            </label>
          </div>
          <label class="field">
            <span>说明</span>
            <input v-model="planForm.remark" maxlength="100" placeholder="例如：含场地费与球费" />
          </label>
          <p class="tip">编辑方案不会改动已生成的账单金额——历史账单是当时的快照。</p>
        </div>
        <div class="modal-foot">
          <button class="btn" @click="planModal = false">取消</button>
          <button class="btn primary" :disabled="savingPlan" @click="savePlan">{{ savingPlan ? '保存中…' : '保存' }}</button>
        </div>
      </div>
    </div>

    <!-- 收款弹窗 -->
    <div v-if="paying" class="mask" @click.self="paying = null">
      <div class="modal">
        <div class="modal-head">
          <h3>确认收款</h3>
          <button class="close" @click="paying = null">×</button>
        </div>
        <div class="form">
          <p class="summary">
            {{ paying.userName || `会员${paying.userId}` }} · {{ paying.title }} · {{ feeApi.money(paying.amount) }}
          </p>
          <label class="field">
            <span>收款方式</span>
            <select v-model="payMethod">
              <option value="转账">微信/支付宝转账</option>
              <option value="现金">现金</option>
              <option value="其他">其他</option>
            </select>
          </label>
          <p class="tip">确认后记为你本次操作，可在账单列表里撤销。</p>
        </div>
        <div class="modal-foot">
          <button class="btn" @click="paying = null">取消</button>
          <button class="btn primary" :disabled="payingSaving" @click="submitPay">{{ payingSaving ? '提交中…' : '确认收款' }}</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.fee-page { min-height: 100vh; background: #faf7f0; padding: 24px 28px 48px; max-width: 1100px; margin: 0 auto; }
.top { display: flex; align-items: center; gap: 16px; margin-bottom: 18px; flex-wrap: wrap; }
.top h1 { font-size: 20px; font-weight: 700; color: #1a2e2a; margin: 0; }
.back { background: none; border: none; color: #14665b; font-size: 14px; cursor: pointer; }
.tabs { margin-left: auto; display: flex; gap: 6px; background: #eef2f0; padding: 4px; border-radius: 10px; flex-wrap: wrap; box-shadow: inset 0 1px 3px rgba(20,102,91,.08); }
.sum-item { background: #faf7f0; padding: 10px 12px; border-radius: 10px; }
.modal { box-shadow: 0 18px 48px rgba(20,102,91,.22); }
.tab { border: none; background: none; padding: 6px 14px; border-radius: 8px; font-size: 13px; font-weight: 600; color: #5a726d; cursor: pointer; }
.tab.active { background: #fff; color: #14665b; box-shadow: 0 1px 4px rgba(20,102,91,.12); }

.hint-card { background: #fff; border-radius: 14px; padding: 32px; text-align: center; box-shadow: 0 2px 8px rgba(20,102,91,.08); }
.hint-card h2 { margin: 0 0 10px; font-size: 17px; color: #1a2e2a; }
.hint-card p { color: #5a726d; font-size: 13px; margin-bottom: 20px; }

.summary-bar { display: flex; gap: 12px; align-items: center; background: #fff; border-radius: 14px; padding: 16px 18px; margin-bottom: 14px; box-shadow: 0 2px 8px rgba(20,102,91,.08); flex-wrap: wrap; }
.sum-item { display: flex; flex-direction: column; gap: 4px; min-width: 96px; }
.sum-label { font-size: 12px; color: #5a726d; }
.sum-value { font-size: 18px; font-weight: 700; color: #1a2e2a; }
.sum-value.warn { color: #b33a2e; }
.sum-value.ok { color: #14665b; }
.sum-tip { margin: 0 0 0 auto; font-size: 12px; color: #8a9a96; }

.bill-card { display: flex; justify-content: space-between; align-items: center; background: #fff; border-radius: 12px; padding: 14px 18px; margin-bottom: 10px; box-shadow: 0 2px 8px rgba(20,102,91,.06); }
.bill-title { font-size: 14px; font-weight: 600; color: #1a2e2a; }
.bill-sub { font-size: 12px; color: #5a726d; margin-top: 4px; }
.bill-right { display: flex; align-items: center; gap: 10px; }
.bill-amount { font-size: 16px; font-weight: 700; color: #1a2e2a; }

.toolbar { display: flex; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
.filters select, .filters input { padding: 8px 12px; border: 1px solid #dfe6e3; border-radius: 8px; font-size: 13px; background: #fff; color: #1a2e2a; }

.plan-card { display: flex; gap: 18px; justify-content: space-between; background: #fff; border-radius: 14px; padding: 16px 18px; margin-bottom: 12px; box-shadow: 0 2px 8px rgba(20,102,91,.08); flex-wrap: wrap; }
.plan-main { flex: 1; min-width: 260px; }
.plan-name { font-size: 15px; font-weight: 700; color: #1a2e2a; }
.plan-sub { font-size: 12px; color: #5a726d; margin-top: 6px; }
.plan-sub .unpaid { color: #b33a2e; }
.progress { height: 6px; background: #eef2f0; border-radius: 999px; margin: 10px 0 6px; overflow: hidden; }
.progress-bar { height: 100%; background: #14665b; border-radius: 999px; transition: width .3s; }
.plan-actions { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }

.debtors { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; font-size: 12px; color: #5a726d; margin-bottom: 12px; }
.debtors-label { font-weight: 600; }
.debtor { background: #fdeee9; color: #b33a2e; padding: 3px 10px; border-radius: 999px; }

.table { width: 100%; border-collapse: separate; border-spacing: 0; background: #fff; border-radius: 12px; overflow: hidden; box-shadow: 0 2px 8px rgba(20,102,91,.08); }
.table th, .table td { padding: 11px 14px; border-bottom: 1px solid #f0efea; font-size: 13px; text-align: left; }
.table thead th { background: #f1f5f3; color: #5a726d; font-weight: 600; font-size: 12px; }
.table tbody tr:last-child td { border-bottom: none; }
.sub { color: #5a726d; font-size: 12px; }
.actions { text-align: right; white-space: nowrap; }

.split-card { background: #fff; border-radius: 14px; padding: 22px; box-shadow: 0 2px 8px rgba(20,102,91,.08); }
.split-card h2 { margin: 0 0 8px; font-size: 16px; color: #1a2e2a; }
.split-tip { margin: 0 0 18px; font-size: 12px; color: #5a726d; line-height: 1.7; }
.split-form { display: flex; gap: 14px; flex-wrap: wrap; margin-bottom: 18px; }
.split-form .field.grow { flex: 1; min-width: 220px; }

.btn { border: none; border-radius: 8px; padding: 7px 14px; cursor: pointer; font-size: 13px; font-weight: 600; background: #e3e8e6; color: #1a2e2a; }
.btn.primary { background: #14665b; color: #fff; }
.btn.danger { background: #b33a2e; color: #fff; }
.btn.warn { background: #7a4f1b; color: #fff; }
.btn:disabled { opacity: .5; cursor: not-allowed; }
.tag { font-size: 11px; padding: 2px 8px; border-radius: 4px; }
.tag.ok { background: #e0f1ec; color: #14665b; }
.tag.warn { background: #fdeee9; color: #b33a2e; }
.tag.off { background: #f0efea; color: #5a726d; margin-left: 6px; }
.loading, .error { padding: 40px; text-align: center; color: #5a726d; }
.error { color: #b33a2e; }

.mask { position: fixed; inset: 0; background: rgba(0,0,0,.4); display: flex; align-items: center; justify-content: center; z-index: 999; }
.modal { width: 480px; max-width: 92vw; background: #fff; border-radius: 14px; overflow: hidden; }
.modal-head { padding: 16px 20px; border-bottom: 1px solid #f0efea; display: flex; align-items: center; justify-content: space-between; }
.modal-head h3 { margin: 0; font-size: 15px; font-weight: 700; color: #1a2e2a; }
.close { background: none; border: none; font-size: 20px; cursor: pointer; color: #5a726d; }
.form { padding: 20px; display: flex; flex-direction: column; gap: 14px; }
.summary { margin: 0; padding: 10px 12px; background: #f4fbf8; border-radius: 8px; color: #14665b; font-size: 13px; font-weight: 600; }
.field { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: #5a726d; }
.field span { font-weight: 500; }
.field input, .field select { padding: 8px 12px; border: 1px solid #e3e8e6; border-radius: 8px; font-size: 14px; color: #1a2e2a; background: #fff; }
.row { display: flex; gap: 12px; }
.field.half { flex: 1; }
.tip { margin: 0; font-size: 12px; color: #8a9a96; }
.modal-foot { padding: 14px 20px; border-top: 1px solid #f0efea; display: flex; justify-content: flex-end; gap: 10px; }

@media (max-width: 640px) {
  .fee-page { padding: 14px 12px 40px; }
  .top h1 { font-size: 18px; flex-basis: 100%; order: 2; }
  .back { order: 1; }
  .tabs { order: 3; margin-left: 0; width: 100%; }
  .tab { flex: 1 0 45%; }
  .sum-tip { margin: 0; }
  .plan-actions { width: 100%; }
  .plan-actions .btn { flex: 1; }
  .table thead { display: none; }
  .table, .table tbody, .table tr, .table td { display: block; width: 100%; }
  .table { background: transparent; box-shadow: none; }
  .table tbody { display: flex; flex-direction: column; gap: 10px; }
  .table tr { background: #fff; border-radius: 12px; box-shadow: 0 2px 8px rgba(20,102,91,.08); }
  .table td { display: flex; justify-content: space-between; gap: 12px; padding: 8px 14px; border-bottom: 1px solid #f4f1ea; }
  .table td::before { content: attr(data-label); color: #5a726d; font-size: 12px; font-weight: 600; }
  .table td.actions { justify-content: flex-end; border-bottom: none; }
  .table td.actions::before { display: none; }
  .row { flex-direction: column; }
  .modal { width: 92vw; }
}
</style>
