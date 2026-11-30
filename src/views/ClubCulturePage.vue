<!-- 俱乐部文化管理（持 settings:manage 权限）：编辑官网首页展示的文化区块 -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useAuth } from '../composables/useAuth'
import { getClubCulture, updateClubCulture, uploadNoticeMedia, type ClubCulture } from '../api/settings'
import { resolveUrl } from '../api/http'
import { useFeedback } from '../composables/useFeedback'
import FeedbackHost from '../components/ui/FeedbackHost.vue'
import LoadingSpinner from '../components/ui/LoadingSpinner.vue'

const emit = defineEmits<{ back: [] }>()
const { isLoggedIn, has } = useAuth()
const fb = useFeedback()

const loading = ref(true)
const saving = ref(false)
const uploading = ref(false)
const error = ref('')
const photosInput = ref<HTMLInputElement | null>(null)

const canAccess = computed(() => isLoggedIn.value && has('settings:manage'))

const form = ref<Required<ClubCulture>>({
  enabled: '0',
  title: '',
  slogan: '',
  intro: '',
  values: '',
  photos: '',
})

/** 照片列表：photos 字段按换行分隔 */
const photoList = computed<string[]>(() =>
  form.value.photos.split('\n').map((s) => s.trim()).filter(Boolean),
)

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const data = await getClubCulture()
    form.value = { ...form.value, ...data }
  } catch (e) {
    error.value = e instanceof Error ? e.message : '加载失败'
  } finally {
    loading.value = false
  }
}

async function save(): Promise<void> {
  if (!form.value.title.trim()) {
    fb.toast.error('请填写俱乐部名称')
    return
  }
  saving.value = true
  try {
    const saved = await updateClubCulture({ ...form.value })
    form.value = { ...form.value, ...saved }
    fb.toast.success(form.value.enabled === '1' ? '已保存，官网首页已展示' : '已保存（当前为隐藏状态）')
  } catch (e) {
    fb.toast.error(e instanceof Error ? e.message : '保存失败')
  } finally {
    saving.value = false
  }
}

function addPhoto(url: string): void {
  const lines = form.value.photos.split('\n').map((s) => s.trim()).filter(Boolean)
  lines.push(url)
  form.value.photos = lines.join('\n')
}

function removePhoto(url: string): void {
  form.value.photos = photoList.value
    .filter((p) => p !== url)
    .join('\n')
}

/** 选择图片后立即上传，返回 /uploads URL 追加进照片列表 */
async function handleUpload(e: Event): Promise<void> {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  uploading.value = true
  try {
    const { mediaUrl } = await uploadNoticeMedia(file)
    addPhoto(mediaUrl)
    fb.toast.success('图片已上传')
  } catch (err) {
    fb.toast.error(err instanceof Error ? err.message : '上传失败')
  } finally {
    uploading.value = false
    input.value = ''
  }
}

onMounted(load)
</script>

<template>
  <div class="admin-page">
    <header class="top">
      <button class="back" @click="emit('back')">← 返回官网</button>
      <h1>俱乐部文化</h1>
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
        <div class="form-card">
          <label class="switch-row">
            <input v-model="form.enabled" type="checkbox" true-value="1" false-value="0" />
            <span>
              <strong>在官网首页展示</strong>
              <small>关闭后官网首页不渲染该区块，配置仍会保留</small>
            </span>
          </label>

          <div class="field">
            <label for="cc-title">俱乐部名称</label>
            <input id="cc-title" v-model="form.title" placeholder="如：数科羽俱乐部" />
          </div>

          <div class="field">
            <label for="cc-slogan">一句话口号</label>
            <input id="cc-slogan" v-model="form.slogan" placeholder="如：让每一个羽毛球爱好者都能打上势均力敌的球局" />
          </div>

          <div class="field">
            <label for="cc-intro">俱乐部介绍</label>
            <textarea id="cc-intro" v-model="form.intro" rows="6" placeholder="介绍俱乐部的来历、氛围、活动安排等，空行分段"></textarea>
          </div>

          <div class="field">
            <label for="cc-values">核心价值观（每行一条）</label>
            <textarea id="cc-values" v-model="form.values" rows="4" placeholder="如：&#10;以球会友&#10;健康第一&#10;公平竞技"></textarea>
          </div>

          <div class="field">
            <label>活动照片</label>
            <div class="photo-grid">
              <div v-for="p in photoList" :key="p" class="photo-item">
                <img :src="resolveUrl(p)" :alt="p" loading="lazy" />
                <button type="button" class="photo-del" aria-label="删除照片" @click="removePhoto(p)">×</button>
              </div>
              <button
                type="button"
                class="photo-add"
                :disabled="uploading"
                @click="photosInput?.click()"
              >
                <LoadingSpinner v-if="uploading" :size="14" label="" />
                <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M12 5v14M5 12h14" />
                </svg>
                <span>{{ uploading ? '上传中…' : '上传图片' }}</span>
              </button>
            </div>
            <input
              ref="photosInput"
              type="file"
              accept="image/*"
              class="hidden-input"
              @change="handleUpload"
            />
          </div>

          <div class="save-row">
            <button class="btn primary" :disabled="saving || loading" @click="save">
              <LoadingSpinner v-if="saving" :size="12" light label="" />
              保存
            </button>
          </div>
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

.form-card { background: #fff; border-radius: 12px; padding: 24px; box-shadow: 0 2px 8px rgba(20,102,91,.08); display: flex; flex-direction: column; gap: 18px; }
.switch-row { display: flex; align-items: flex-start; gap: 10px; padding: 12px 14px; background: #f1f5f3; border-radius: 10px; cursor: pointer; }
.switch-row input { width: 16px; height: 16px; margin-top: 3px; accent-color: #14665b; }
.switch-row strong { display: block; font-size: 14px; color: #1a2e2a; }
.switch-row small { display: block; margin-top: 2px; font-size: 12px; color: #5a726d; }

.field { display: flex; flex-direction: column; gap: 6px; }
.field label { font-size: 13px; font-weight: 600; color: #1a2e2a; }
.field input, .field textarea { width: 100%; padding: 9px 12px; border: 1px solid #e3e8e6; border-radius: 8px; font-size: 13px; font-family: inherit; color: #1a2e2a; background: #fff; resize: vertical; transition: border-color .15s ease, box-shadow .15s ease; }
.field input:focus, .field textarea:focus { outline: none; border-color: #14665b; box-shadow: 0 0 0 3px rgba(20,102,91,.12); }

.photo-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 10px; }
.photo-item { position: relative; aspect-ratio: 1; border-radius: 10px; overflow: hidden; box-shadow: 0 2px 8px rgba(20,102,91,.08); }
.photo-item img { width: 100%; height: 100%; object-fit: cover; display: block; }
.photo-del { position: absolute; top: 6px; right: 6px; width: 22px; height: 22px; border: none; border-radius: 50%; background: rgba(26,46,42,.6); color: #fff; font-size: 14px; line-height: 1; cursor: pointer; transition: background .15s ease; }
.photo-del:hover { background: rgba(160,82,45,.85); }
.photo-add { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; aspect-ratio: 1; border: 1px dashed #c5d3cd; border-radius: 10px; background: #faf7f0; color: #5a726d; font-size: 12px; font-family: inherit; cursor: pointer; transition: border-color .15s ease, color .15s ease; }
.photo-add:hover:not(:disabled) { border-color: #14665b; color: #14665b; }
.photo-add:disabled { opacity: .6; cursor: not-allowed; }
.photo-add svg { width: 22px; height: 22px; }
.hidden-input { display: none; }

.save-row { display: flex; justify-content: flex-end; padding-top: 4px; border-top: 1px solid #f0efea; }

@media (max-width: 640px) {
  .admin-page { padding: 16px 14px 40px; }
  .top { flex-wrap: wrap; gap: 10px; margin-bottom: 16px; }
  .top h1 { font-size: 18px; order: 2; flex-basis: 100%; }
  .back { order: 1; }
  .refresh-btn { order: 3; margin-left: 0; flex: 1; }
  .form-card { padding: 16px; }
}
</style>
