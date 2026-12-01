<!-- 球场预定：日期 × 场地 × 时段的格子选择，附「我的预定」与管理员的全量视图 -->
<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useAuth } from '../composables/useAuth'
import * as bookingApi from '../api/booking'

const emit = defineEmits<{ back: [] }>()
const { isLoggedIn, has } = useAuth()

const canManage = computed(() => isLoggedIn.value && has('court:manage'))

type Tab = 'board' | 'mine' | 'all'
const tab = ref<Tab>('board')

const loading = ref(false)
const error = ref('')
const board = ref<bookingApi.CourtDayBoard | null>(null)
const selectedDate = ref('')
const mine = ref<bookingApi.CourtBookingItem[]>([])
const all = ref<bookingApi.CourtBookingItem[]>([])

/** 正在预定的格子；null 表示弹窗关闭 */
const picking = ref<{ court: bookingApi.CourtBoard; slot: bookingApi.CourtSlot } | null>(null)
const contact = ref('')
const remark = ref('')
const submitting = ref(false)

async function loadBoard(date?: string): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const data = await bookingApi.fetchBoard(date)
    board.value = data
    selectedDate.value = data.date
  } catch (e) {
    error.value = e instanceof Error ? e.message : '加载失败'
  } finally {
    loading.value = false
  }
}

async function loadMine(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    mine.value = await bookingApi.myBookings()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '加载失败'
  } finally {
    loading.value = false
  }
}

async function loadAll(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    all.value = await bookingApi.dayBookings(selectedDate.value)
  } catch (e) {
    error.value = e instanceof Error ? e.message : '加载失败'
  } finally {
    loading.value = false
  }
}

function reload(): void {
  if (tab.value === 'board') void loadBoard(selectedDate.value)
  else if (tab.value === 'mine') void loadMine()
  else void loadAll()
}

watch(tab, () => {
  if (!isLoggedIn.value) return
  reload()
})

function pickDate(date: string): void {
  if (date === selectedDate.value) return
  selectedDate.value = date
  if (tab.value === 'board') void loadBoard(date)
  else if (tab.value === 'all') void loadAll()
}

/** 点空闲格子 → 填联系方式和备注；点自己的 → 确认取消 */
function onSlotClick(court: bookingApi.CourtBoard, slot: bookingApi.CourtSlot): void {
  if (slot.status === 'FREE') {
    if (!court.bookable) {
      alert('该场地当前不可预定，请选择其他场地或日期')
      return
    }
    picking.value = { court, slot }
    contact.value = ''
    remark.value = ''
    return
  }
  if (slot.status === 'MINE' && slot.bookingId) {
    void cancel(slot.bookingId)
  }
}

async function submitBooking(): Promise<void> {
  const target = picking.value
  if (!target) return
  submitting.value = true
  try {
    await bookingApi.bookSlot({
      courtId: target.court.courtId,
      bookingDate: selectedDate.value,
      startTime: target.slot.startTime,
      contact: contact.value.trim() || undefined,
      remark: remark.value.trim() || undefined,
    })
    picking.value = null
    await loadBoard(selectedDate.value)
  } catch (e) {
    // 手慢被别人抢了：刷新盘面，让用户看到真实状态再选
    alert(e instanceof Error ? e.message : '预定失败')
    await loadBoard(selectedDate.value)
  } finally {
    submitting.value = false
  }
}

async function cancel(id: number): Promise<void> {
  if (!confirm('确定要取消这个时段的预定吗？')) return
  try {
    await bookingApi.cancelBooking(id)
    if (tab.value === 'board') await loadBoard(selectedDate.value)
    else if (tab.value === 'mine') await loadMine()
    else await loadAll()
  } catch (e) {
    alert(e instanceof Error ? e.message : '取消失败')
  }
}

function statusText(slot: bookingApi.CourtSlot): string {
  switch (slot.status) {
    case 'MINE':
      return '我的'
    case 'TAKEN':
      return '已约'
    case 'PAST':
      return '已过'
    case 'CLOSED':
      return '未开放'
    default:
      return ''
  }
}

function dateChip(date: string): string {
  const { today } = board.value ?? { today: '' }
  if (date === today) return '今天'
  const d = new Date(`${date}T00:00:00`)
  const t = new Date(`${today}T00:00:00`)
  const diff = Math.round((d.getTime() - t.getTime()) / 86400000)
  if (diff === 1) return '明天'
  if (diff === 2) return '后天'
  return `${d.getMonth() + 1}/${d.getDate()}`
}

onMounted(() => {
  if (isLoggedIn.value) void loadBoard()
})
</script>

<template>
  <div class="booking-page">
    <header class="top">
      <button class="back" @click="emit('back')">← 返回官网</button>
      <h1>球场预定</h1>
      <div v-if="canManage" class="tabs">
        <button :class="['tab', tab === 'board' && 'active']" @click="tab = 'board'">时段表</button>
        <button :class="['tab', tab === 'mine' && 'active']" @click="tab = 'mine'">我的预定</button>
        <button :class="['tab', tab === 'all' && 'active']" @click="tab = 'all'">全部预定</button>
      </div>
      <div v-else-if="isLoggedIn" class="tabs">
        <button :class="['tab', tab === 'board' && 'active']" @click="tab = 'board'">时段表</button>
        <button :class="['tab', tab === 'mine' && 'active']" @click="tab = 'mine'">我的预定</button>
      </div>
    </header>

    <section v-if="!isLoggedIn" class="hint-card">
      <h2>登录后可预定球场</h2>
      <p>预定需要落到人头上：便于临时协调，也避免占着场地不来。</p>
      <button class="btn primary" @click="emit('back')">返回并登录</button>
    </section>

    <template v-else>
      <!-- 日期条：今天起，天数由场地配置决定 -->
      <div v-if="board && tab !== 'mine'" class="date-strip">
        <button
          v-for="d in board.bookingDates"
          :key="d"
          :class="['date-chip', d === selectedDate && 'active']"
          :title="bookingApi.formatDateLabel(d)"
          @click="pickDate(d)"
        >{{ dateChip(d) }}</button>
      </div>

      <div v-if="loading" class="loading">加载中…</div>
      <div v-else-if="error" class="error">{{ error }}</div>

      <!-- 时段表 -->
      <template v-else-if="tab === 'board'">
        <p class="legend">
          <span class="dot free"></span>可预定
          <span class="dot taken"></span>已被预定
          <span class="dot mine"></span>我的预定
          <span class="dot past"></span>已过去
          <span class="tip">点击空闲时段即可预定；点击「我的」可取消</span>
        </p>
        <div v-if="!board || board.courts.length === 0" class="loading">还没有启用的球场，请先到「球场管理」添加</div>
        <div v-for="c in board?.courts" :key="c.courtId" class="court-card">
          <div class="court-head">
            <div>
              <h3>{{ c.courtName }}</h3>
              <p class="sub">
                {{ c.address || '地址未填写' }} · 开放 {{ c.openTime }}–{{ c.closeTime }} · 每场 {{ c.slotMinutes }} 分钟
              </p>
            </div>
            <div class="court-meta">
              <span :class="['tag', c.bookingEnabled ? 'ok' : 'off']">
                {{ c.bookingEnabled ? '可预定' : '未开放预定' }}
              </span>
              <span class="booked">{{ c.bookedCount }} 个时段已约</span>
            </div>
          </div>
          <div class="slots">
            <button
              v-for="s in c.slots"
              :key="s.startTime"
              :class="['slot', s.status.toLowerCase()]"
              :disabled="s.status !== 'FREE' && s.status !== 'MINE'"
              :title="`${s.startTime}-${s.endTime}${s.owner ? ' · ' + s.owner : ''}${s.remark ? ' · ' + s.remark : ''}`"
              @click="onSlotClick(c, s)"
            >
              <span class="slot-time">{{ s.startTime }}</span>
              <span class="slot-state">{{ statusText(s) || s.endTime }}</span>
            </button>
          </div>
        </div>
      </template>

      <!-- 我的预定 -->
      <template v-else-if="tab === 'mine'">
        <div v-if="mine.length === 0" class="loading">还没有预定，去「时段表」挑一个时段吧</div>
        <table v-else class="table">
          <thead>
            <tr>
              <th>日期</th>
              <th>时段</th>
              <th>球场</th>
              <th>联系方式</th>
              <th>备注</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="b in mine" :key="b.id">
              <td data-label="日期">{{ b.bookingDate }}</td>
              <td data-label="时段">{{ b.startTime }}–{{ b.endTime }}</td>
              <td data-label="球场">{{ b.courtName || '—' }}</td>
              <td class="sub" data-label="联系方式">{{ b.contact || '—' }}</td>
              <td class="sub" data-label="备注">{{ b.remark || '—' }}</td>
              <td class="actions">
                <button v-if="b.cancellable" class="btn warn" @click="cancel(b.id)">取消</button>
                <span v-else class="sub">已结束</span>
              </td>
            </tr>
          </tbody>
        </table>
      </template>

      <!-- 管理员：某天全部预定 -->
      <template v-else>
        <div v-if="all.length === 0" class="loading">{{ selectedDate }} 还没有任何预定</div>
        <table v-else class="table">
          <thead>
            <tr>
              <th>时段</th>
              <th>球场</th>
              <th>预定人</th>
              <th>联系方式</th>
              <th>备注</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="b in all" :key="b.id">
              <td data-label="时段">{{ b.startTime }}–{{ b.endTime }}</td>
              <td data-label="球场">{{ b.courtName || '—' }}</td>
              <td data-label="预定人">{{ b.userName || `会员${b.userId}` }}</td>
              <td class="sub" data-label="联系方式">{{ b.contact || '—' }}</td>
              <td class="sub" data-label="备注">{{ b.remark || '—' }}</td>
              <td class="actions">
                <button v-if="b.cancellable" class="btn danger" @click="cancel(b.id)">取消</button>
                <span v-else class="sub">已结束</span>
              </td>
            </tr>
          </tbody>
        </table>
      </template>
    </template>

    <!-- 预定弹窗 -->
    <div v-if="picking" class="mask" @click.self="picking = null">
      <div class="modal">
        <div class="modal-head">
          <h3>预定 {{ picking.court.courtName }}</h3>
          <button class="close" @click="picking = null">×</button>
        </div>
        <div class="form">
          <p class="summary">
            {{ selectedDate }} · {{ picking.slot.startTime }}–{{ picking.slot.endTime }}
          </p>
          <label class="field">
            <span>联系方式（选填）</span>
            <input v-model="contact" maxlength="32" placeholder="手机号或微信号，便于临时协调" />
          </label>
          <label class="field">
            <span>备注（选填）</span>
            <input v-model="remark" maxlength="100" placeholder="例如：4 人、练习双打" />
          </label>
          <p class="tip">预定时段请按时到场；来不了就取消，让出场地。</p>
        </div>
        <div class="modal-foot">
          <button class="btn" @click="picking = null">取消</button>
          <button class="btn primary" :disabled="submitting" @click="submitBooking">
            {{ submitting ? '提交中…' : '确认预定' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.booking-page { min-height: 100vh; background: #faf7f0; padding: 24px 28px 48px; max-width: 1180px; margin: 0 auto; }
.top { display: flex; align-items: center; gap: 16px; margin-bottom: 18px; flex-wrap: wrap; }
.top h1 { font-size: 20px; font-weight: 700; color: #1a2e2a; margin: 0; }
.back { background: none; border: none; color: #14665b; font-size: 14px; cursor: pointer; }
.tabs { margin-left: auto; display: flex; gap: 6px; background: #eef2f0; padding: 4px; border-radius: 10px; }
.tab { border: none; background: none; padding: 6px 14px; border-radius: 8px; font-size: 13px; font-weight: 600; color: #5a726d; cursor: pointer; }
.tab.active { background: #fff; color: #14665b; box-shadow: 0 1px 4px rgba(20,102,91,.12); }

.hint-card { background: #fff; border-radius: 14px; padding: 32px; text-align: center; box-shadow: 0 2px 8px rgba(20,102,91,.08); }
.hint-card h2 { margin: 0 0 10px; font-size: 17px; color: #1a2e2a; }
.hint-card p { color: #5a726d; font-size: 13px; margin-bottom: 20px; }

.date-strip { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 6px; margin-bottom: 14px; }
.date-chip { flex: 0 0 auto; border: 1px solid #dfe6e3; background: #fff; color: #1a2e2a; border-radius: 999px; padding: 7px 16px; font-size: 13px; font-weight: 600; cursor: pointer; }
.date-chip.active { background: #14665b; border-color: #14665b; color: #fff; }

.legend { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; font-size: 12px; color: #5a726d; margin: 0 0 12px; }
.dot { width: 10px; height: 10px; border-radius: 3px; display: inline-block; margin-right: 4px; }
.dot.free { background: #e0f1ec; border: 1px solid #14665b; }
.dot.taken { background: #f0efea; border: 1px solid #d9d6cf; }
.dot.mine { background: #14665b; }
.dot.past { background: #e7e4dc; }
.legend .tip { margin-left: auto; }

.court-card { background: #fff; border-radius: 14px; padding: 16px 18px; margin-bottom: 14px; box-shadow: 0 2px 8px rgba(20,102,91,.08); }
.court-head { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; margin-bottom: 12px; flex-wrap: wrap; }
.court-head h3 { margin: 0 0 4px; font-size: 16px; color: #1a2e2a; }
.sub { color: #5a726d; font-size: 12px; margin: 0; }
.court-meta { display: flex; align-items: center; gap: 10px; }
.booked { font-size: 12px; color: #5a726d; }
.tag { font-size: 11px; padding: 2px 8px; border-radius: 4px; }
.tag.ok { background: #e0f1ec; color: #14665b; }
.tag.off { background: #f0efea; color: #5a726d; }

.slots { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 8px; }
.slot { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 8px 4px; border-radius: 10px; border: 1px solid #dfe6e3; background: #fff; cursor: pointer; font-family: inherit; transition: transform .12s, border-color .12s; }
.slot:hover:not(:disabled) { transform: translateY(-1px); border-color: #14665b; }
.slot .slot-time { font-size: 14px; font-weight: 700; color: #1a2e2a; }
.slot .slot-state { font-size: 11px; color: #5a726d; }
.slot.free { background: #f4fbf8; border-color: #b7dcd2; }
.slot.taken { background: #f0efea; cursor: not-allowed; }
.slot.taken .slot-time { color: #8a9a96; }
.slot.mine { background: #14665b; border-color: #14665b; }
.slot.mine .slot-time, .slot.mine .slot-state { color: #fff; }
.slot.past, .slot.closed { background: #f7f5f0; cursor: not-allowed; opacity: .65; }

.table { width: 100%; border-collapse: separate; border-spacing: 0; background: #fff; border-radius: 12px; overflow: hidden; box-shadow: 0 2px 8px rgba(20,102,91,.08); }
.table th, .table td { padding: 11px 14px; border-bottom: 1px solid #f0efea; font-size: 13px; text-align: left; }
.table thead th { background: #f1f5f3; color: #5a726d; font-weight: 600; font-size: 12px; }
.table tbody tr:last-child td { border-bottom: none; }
.actions { text-align: right; }
.btn { border: none; border-radius: 8px; padding: 7px 14px; cursor: pointer; font-size: 13px; font-weight: 600; background: #e3e8e6; color: #1a2e2a; }
.btn.primary { background: #14665b; color: #fff; }
.btn.danger { background: #b33a2e; color: #fff; }
.btn.warn { background: #7a4f1b; color: #fff; }
.btn:disabled { opacity: .6; cursor: not-allowed; }
.loading, .error { padding: 40px; text-align: center; color: #5a726d; }
.error { color: #b33a2e; }

.mask { position: fixed; inset: 0; background: rgba(0,0,0,.4); display: flex; align-items: center; justify-content: center; z-index: 999; }
.modal { width: 440px; max-width: 92vw; background: #fff; border-radius: 14px; overflow: hidden; }
.modal-head { padding: 16px 20px; border-bottom: 1px solid #f0efea; display: flex; align-items: center; justify-content: space-between; }
.modal-head h3 { margin: 0; font-size: 15px; font-weight: 700; color: #1a2e2a; }
.close { background: none; border: none; font-size: 20px; cursor: pointer; color: #5a726d; }
.form { padding: 20px; display: flex; flex-direction: column; gap: 14px; }
.summary { margin: 0; padding: 10px 12px; background: #f4fbf8; border-radius: 8px; color: #14665b; font-size: 13px; font-weight: 600; }
.field { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: #5a726d; }
.field span { font-weight: 500; }
.field input { padding: 8px 12px; border: 1px solid #e3e8e6; border-radius: 8px; font-size: 14px; color: #1a2e2a; }
.tip { margin: 0; font-size: 12px; color: #8a9a96; }
.modal-foot { padding: 14px 20px; border-top: 1px solid #f0efea; display: flex; justify-content: flex-end; gap: 10px; }

@media (max-width: 640px) {
  .booking-page { padding: 14px 12px 40px; }
  .top h1 { font-size: 18px; flex-basis: 100%; order: 2; }
  .back { order: 1; }
  .tabs { order: 3; margin-left: 0; width: 100%; }
  .tab { flex: 1; }
  .legend .tip { margin-left: 0; width: 100%; }
  .slots { grid-template-columns: repeat(auto-fill, minmax(78px, 1fr)); gap: 6px; }
  .table thead { display: none; }
  .table, .table tbody, .table tr, .table td { display: block; width: 100%; }
  .table { background: transparent; box-shadow: none; }
  .table tbody { display: flex; flex-direction: column; gap: 10px; }
  .table tr { background: #fff; border-radius: 12px; box-shadow: 0 2px 8px rgba(20,102,91,.08); }
  .table td { display: flex; justify-content: space-between; gap: 12px; padding: 8px 14px; border-bottom: 1px solid #f4f1ea; }
  .table td::before { content: attr(data-label); color: #5a726d; font-size: 12px; font-weight: 600; }
  .table td.actions { justify-content: flex-end; border-bottom: none; }
  .table td.actions::before { display: none; }
  .modal { width: 92vw; }
}
</style>
