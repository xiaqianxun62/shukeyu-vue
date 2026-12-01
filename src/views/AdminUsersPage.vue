<!-- 用户管理页面：RBAC 角色分配（持 user:manage 权限） -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useAuth } from '../composables/useAuth'
import { useFeedback } from '../composables/useFeedback'
import * as usersApi from '../api/users'
import SmartImage from '../components/SmartImage.vue'
import LoadingSpinner from '../components/ui/LoadingSpinner.vue'
import FeedbackHost from '../components/ui/FeedbackHost.vue'

const emit = defineEmits<{ back: [] }>()

const { toast, confirm } = useFeedback()

const { isLoggedIn, has } = useAuth()
const loading = ref(true)
const list = ref<usersApi.UserItem[]>([])
const rolesList = ref<usersApi.RoleItem[]>([])
/** 角色 → 权限码矩阵，用于在分配弹窗里说明每个角色包含哪些权限 */
const rolePermissions = ref<usersApi.RolePermissionItem[]>([])
/** 搜索关键词：姓名 / 账号 / 用户 ID */
const keyword = ref('')
/** 每个用户的当前角色码：userId -> 角色码组（降序） */
const roleMap = ref<Record<number, string[]>>({})
const resettingId = ref<number | null>(null)
const error = ref('')

const canAccess = computed(() => isLoggedIn.value && has('user:manage'))

/** 按姓名 / 昵称 / 账号 / ID 过滤，避免人多时在一长串里翻 */
const filteredList = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw) return list.value
  return list.value.filter((u) =>
    [u.name, u.nickname, u.account, String(u.id)]
      .some((v) => (v ?? '').toLowerCase().includes(kw)),
  )
})

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [users, roles, matrix] = await Promise.all([
      usersApi.listUsers(),
      usersApi.listRoles(),
      usersApi.listRolePermissions(),
    ])
    list.value = users
    rolesList.value = roles
    rolePermissions.value = matrix
    // 每人查一次当前角色（量级 = 社团人数，可接受；后端有 Redis 缓存）
    const entries = await Promise.all(
      users.map(async (u) => [u.id, await usersApi.getUserRoles(u.id)] as const),
    )
    roleMap.value = Object.fromEntries(entries)
  } catch (e) {
    error.value = e instanceof Error ? e.message : '加载失败'
  } finally {
    loading.value = false
  }
}

/* ---------- 角色分配模态框 ---------- */
const modalOpen = ref(false)
const editingUser = ref<usersApi.UserItem | null>(null)
const picked = ref<string[]>([])
const saving = ref(false)

function openRoles(u: usersApi.UserItem): void {
  editingUser.value = u
  picked.value = [...(roleMap.value[u.id] ?? [])]
  modalOpen.value = true
}

function closeModal(): void {
  modalOpen.value = false
  editingUser.value = null
}

function toggleRole(code: string): void {
  picked.value = picked.value.includes(code)
    ? picked.value.filter((c) => c !== code)
    : [...picked.value, code]
}

async function saveRoles(): Promise<void> {
  const u = editingUser.value
  if (!u) return
  saving.value = true
  try {
    const assigned = await usersApi.assignRoles(u.id, picked.value)
    roleMap.value = { ...roleMap.value, [u.id]: assigned }
    closeModal()
    toast.success(`已更新「${u.name}」的角色`)
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '操作失败')
  } finally {
    saving.value = false
  }
}

/** 某个角色包含的权限中文名，用于分配弹窗里「勾它等于给了什么」 */
function rolePermsText(code: string): string {
  const found = rolePermissions.value.find((r) => r.code === code)
  if (!found || !found.permissions.length) return '无管理权限'
  return found.permissions.map((p) => p.name).join('、')
}

/** 角色列显示文本：按权限从低到高映射已授角色 */
function roleText(u: usersApi.UserItem): string {
  const codes = roleMap.value[u.id] ?? []
  if (!codes.length) return '普通社员'
  return codes
    .map((c) => rolesList.value.find((r) => r.code === c)?.name ?? c)
    .join('、')
}

async function resetPassword(u: usersApi.UserItem): Promise<void> {
  const ok = await confirm({
    title: '重置密码',
    message: `确定要把用户「${u.name}」的密码重置为 123456 吗？重置后请尽快通知本人登录修改。`,
    confirmText: '重置为 123456',
    danger: true,
  })
  if (!ok) return
  resettingId.value = u.id
  try {
    await usersApi.resetPassword(u.id)
    toast.success(`「${u.name}」的密码已重置为 123456`)
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '操作失败')
  } finally {
    resettingId.value = null
  }
}

function initial(name: string): string {
  return (name || '?').charAt(0)
}

const AVATAR_COLORS = ['#e5c84b', '#14665b', '#b33a2e', '#5a726d', '#7a4f1b', '#2e5c52']
function colorFor(id: number): string {
  return AVATAR_COLORS[id % AVATAR_COLORS.length]
}

onMounted(load)
</script>

<template>
  <div class="admin-page">
    <header class="top">
      <button class="back" @click="emit('back')">← 返回官网</button>
      <h1>用户管理</h1>
      <input
        v-if="canAccess"
        v-model="keyword"
        class="search"
        placeholder="搜索姓名 / 账号 / ID"
      />
      <span v-if="canAccess" class="hint">
        {{ keyword.trim() ? `${filteredList.length} / ${list.length}` : `共 ${list.length}` }} 位用户
      </span>
    </header>

    <section v-if="!canAccess" class="denied">
      <h2>需要 user:manage 权限</h2>
      <p>请用社长或系统管理员账号登录后再访问此页面。</p>
      <button class="btn primary" @click="emit('back')">返回</button>
    </section>

    <section v-else class="content">
      <!-- 骨架屏 -->
      <table v-if="loading" class="admin-skeleton" aria-label="用户列表加载中">
        <tbody>
          <tr v-for="n in 5" :key="n" class="sk-row">
            <td>
              <div class="admin-sk-line admin-sk-w34"></div>
              <div class="admin-sk-line admin-sk-w16 admin-sk-mt6"></div>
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
            <circle cx="12" cy="8" r="4" /><path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
          </svg>
        </span>
        <p class="admin-state-text">还没有任何注册用户</p>
      </div>

      <table v-else class="users-table">
        <thead>
          <tr>
            <th>用户</th>
            <th>性别</th>
            <th>ELO</th>
            <th>战绩</th>
            <th>角色</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="u in filteredList" :key="u.id">
            <td class="user-cell" data-label="用户">
              <div class="avatar" :style="{ background: colorFor(u.id) }">
                <SmartImage v-if="u.avatar" :src="u.avatar" class="avatar-img" />
                <span v-else>{{ initial(u.name) }}</span>
              </div>
              <div class="user-info">
                <div class="user-name">
                  {{ u.name }}
                  <span v-if="u.isVerified === 1" class="tag admin">已认证</span>
                </div>
                <div class="user-sub">
                  #{{ u.id }}<span v-if="u.account"> · {{ u.account }}</span>
                </div>
              </div>
            </td>
            <td data-label="性别">{{ u.gender === 1 ? '男' : u.gender === 2 ? '女' : '-' }}</td>
            <td data-label="ELO">{{ u.rating }}</td>
            <td data-label="战绩">{{ u.winCount }}胜 / {{ u.lossCount }}负 · {{ u.gamesPlayed }}场</td>
            <td data-label="角色">{{ roleText(u) }}</td>
            <td class="actions">
              <button class="btn primary" @click="openRoles(u)">分配角色</button>
              <button
                class="btn warn"
                :disabled="resettingId === u.id"
                @click="resetPassword(u)"
              >
                <LoadingSpinner v-if="resettingId === u.id" :size="12" light label="" />
                {{ resettingId === u.id ? '重置中…' : '重置密码' }}
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </section>

    <!-- 角色分配模态框 -->
    <Transition name="modal-mask">
      <div v-if="modalOpen && editingUser" class="modal-mask" @click.self="closeModal">
        <Transition name="modal-pop" appear>
          <div v-if="modalOpen && editingUser" class="modal">
            <h3>分配角色 · {{ editingUser.name }}</h3>
            <p class="modal-hint">
              整体覆盖：勾选的角色会替换该用户现有角色；全部不勾 = 降回普通社员。
              系统管理员角色仅 ADMIN 可授，且至少保留一名系统管理员。
            </p>
            <div class="role-picker">
              <label
                v-for="r in rolesList"
                :key="r.code"
                class="role-option"
                :class="{ picked: picked.includes(r.code) }"
              >
                <input
                  type="checkbox"
                  :checked="picked.includes(r.code)"
                  @change="toggleRole(r.code)"
                />
                <span class="role-name">{{ r.name }}</span>
                <span class="role-code">{{ r.code }}</span>
                <span class="role-perms">{{ rolePermsText(r.code) }}</span>
              </label>
            </div>
            <div class="modal-actions">
              <button class="btn" @click="closeModal">取消</button>
              <button class="btn primary" :disabled="saving" @click="saveRoles">
                <LoadingSpinner v-if="saving" :size="13" light label="" />
                {{ saving ? '保存中…' : '保存' }}
              </button>
            </div>
          </div>
        </Transition>
      </div>
    </Transition>

    <FeedbackHost />
  </div>
</template>

<style scoped>
.admin-page {
  min-height: 100vh;
  background: #faf7f0;
  padding: 24px 28px 48px;
  max-width: 1100px;
  margin: 0 auto;
}
.top {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 24px;
}
.top h1 { font-size: 20px; font-weight: 700; color: #1a2e2a; margin: 0; }
.back {
  background: none; border: none; color: #14665b; font-size: 14px; cursor: pointer;
  transition: transform .15s ease;
}
.back:hover { color: #0e4a43; }
.back:active { transform: translateX(-2px); }
.hint { color: #5a726d; font-size: 13px; white-space: nowrap; }
.search {
  margin-left: auto; padding: 7px 12px; border: 1px solid #e4e0d5; border-radius: 8px;
  font-size: 13px; color: #1a2e2a; min-width: 200px;
}
.search:focus { outline: none; border-color: #14665b; }
.denied {
  text-align: center; padding: 60px 20px; color: #1a2e2a;
}
.denied h2 { margin: 0 0 12px; }
.denied p { color: #5a726d; margin-bottom: 24px; }
.btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  border: none; border-radius: 8px; padding: 8px 16px; cursor: pointer;
  font-size: 13px; font-weight: 600;
  transition: background .2s ease, box-shadow .2s ease, transform .1s ease;
}
.btn.primary { background: #14665b; color: #fff; }
.btn.primary:hover:not(:disabled) { background: #0e5249; box-shadow: 0 3px 10px rgba(20,102,91,.22); }
.btn.warn { background: #7a4f1b; color: #fff; margin-left: 8px; }
.btn.warn:hover:not(:disabled) { background: #674217; box-shadow: 0 3px 10px rgba(122,79,27,.22); }
.btn:active:not(:disabled) { transform: scale(.97); }
.btn:disabled { opacity: .6; cursor: not-allowed; }
.users-table {
  width: 100%; border-collapse: separate; border-spacing: 0;
  background: #fff; border-radius: 12px; overflow: hidden;
  box-shadow: 0 2px 8px rgba(20,102,91,.08);
}
.users-table th, .users-table td {
  text-align: left; padding: 12px 14px;
  border-bottom: 1px solid #f0efea;
  font-size: 13px;
}
.users-table th { color: #5a726d; font-weight: 600; }
.users-table tbody tr { transition: background .15s ease; }
.users-table tbody tr:hover { background: #f7faf9; }
.user-cell { display: flex; align-items: center; gap: 10px; }
.avatar {
  width: 36px; height: 36px; border-radius: 50%; flex: none;
  display: flex; align-items: center; justify-content: center;
  color: #fff; font-weight: 700; font-size: 15px; overflow: hidden;
}
.avatar-img { width: 100%; height: 100%; object-fit: cover; }
.user-name { font-weight: 600; color: #1a2e2a; display: flex; align-items: center; gap: 6px; }
.user-sub { color: #8a9a96; font-size: 12px; margin-top: 2px; }
.tag.admin {
  background: #ede7d3; color: #7a4f1b; padding: 1px 8px; border-radius: 10px; font-size: 11px;
}
.actions { white-space: nowrap; }
.modal-mask {
  position: fixed; inset: 0; background: rgba(26,46,42,.45);
  backdrop-filter: blur(2px); -webkit-backdrop-filter: blur(2px);
  display: flex; align-items: center; justify-content: center; z-index: 50;
}
.modal-mask-enter-active, .modal-mask-leave-active { transition: opacity .22s ease; }
.modal-mask-enter-from, .modal-mask-leave-to { opacity: 0; }
.modal-pop-enter-active { transition: transform .28s cubic-bezier(.2,.8,.2,1), opacity .22s ease; }
.modal-pop-leave-active { transition: transform .18s ease-in, opacity .18s ease-in; }
.modal-pop-enter-from { opacity: 0; transform: translateY(16px) scale(.97); }
.modal-pop-leave-to { opacity: 0; transform: translateY(6px) scale(.985); }
.modal {
  background: #fff; border-radius: 14px; padding: 22px 24px; width: min(480px, 92vw);
  box-shadow: 0 12px 40px rgba(0,0,0,.2);
}
.modal h3 { margin: 0 0 8px; color: #1a2e2a; }
.modal-hint { margin: 0 0 14px; font-size: 12px; color: #5a726d; line-height: 1.6; }
.role-picker { display: flex; flex-direction: column; gap: 8px; margin-bottom: 18px; }
.role-option {
  display: flex; align-items: center; flex-wrap: wrap; gap: 4px 10px; padding: 10px 12px;
  border: 1px solid #e4e0d5; border-radius: 10px; cursor: pointer; font-size: 13px;
}
.role-option.picked { border-color: #14665b; background: #eef4f2; }
.role-name { font-weight: 600; color: #1a2e2a; }
.role-code { margin-left: auto; color: #8a9a96; font-size: 12px; }
.role-perms { flex-basis: 100%; padding-left: 26px; color: #5a726d; font-size: 11px; line-height: 1.5; }
.modal-actions { display: flex; justify-content: flex-end; gap: 10px; }

/* ===== 手机适配（≤640px） ===== */
@media (max-width: 640px) {
  .admin-page { padding: 16px 14px 40px; }
  .top { flex-wrap: wrap; gap: 10px; margin-bottom: 16px; }
  .top h1 { font-size: 18px; }
  .search { margin-left: 0; width: 100%; }
  .hint { width: 100%; font-size: 12px; }

  /* 表格转卡片 */
  .users-table thead { display: none; }
  .users-table, .users-table tbody, .users-table tr, .users-table td {
    display: block; width: 100%;
  }
  .users-table { background: transparent; box-shadow: none; border-radius: 0; }
  .users-table tbody { display: flex; flex-direction: column; gap: 10px; }
  .users-table tr {
    background: #fff; border-radius: 12px; padding: 4px 0;
    box-shadow: 0 2px 8px rgba(20,102,91,.08);
  }
  .users-table td {
    display: flex; align-items: center; justify-content: space-between;
    gap: 12px; padding: 8px 14px; border-bottom: 1px solid #f4f1ea;
    font-size: 13px;
  }
  .users-table td:last-child { border-bottom: none; }
  .users-table td::before {
    content: attr(data-label);
    color: #5a726d; font-size: 12px; font-weight: 600; flex-shrink: 0;
  }
  .users-table td.user-cell { justify-content: flex-start; }
  .users-table td.user-cell::before { display: none; }
  .users-table td.actions {
    flex-direction: row; justify-content: flex-end; padding-top: 10px;
  }
  .users-table td.actions::before { display: none; }
  .users-table td.actions .btn { flex: 1; }
  .actions .btn.warn { margin-left: 0; }

  .modal { width: 92vw; padding: 18px 16px; }
  .modal-actions { flex-direction: column-reverse; }
  .modal-actions .btn { width: 100%; }
}
</style>
