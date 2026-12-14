<script setup lang="ts">
/**
 * 日常分享：球友图文动态广场。
 * 列表 / 详情公开可逛；发布 / 点赞 / 评论需登录（未登录引导去登录页）。
 * 删帖限本人或管理员（settings:manage），评论限评论人 / 帖主 / 管理员。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useAuth } from '../composables/useAuth'
import SmartImage from '../components/SmartImage.vue'
import LoadingSpinner from '../components/ui/LoadingSpinner.vue'
import * as shareApi from '../api/share'
import type { ShareDetail, SharePost } from '../api/share'

const emit = defineEmits<{ back: [] }>()
const { isLoggedIn, has, user } = useAuth()

/* ---------- 列表 ---------- */
const loading = ref(true)
const error = ref('')
const items = ref<SharePost[]>([])
const page = ref(1)
const pages = ref(0)
const total = ref(0)
const category = ref('')
const keywordInput = ref('')
const keyword = ref('')
const mine = ref(false)
const brand = ref('')
const brandOptions = ref<string[]>([])
const recommendedOnly = ref(false)
const pageSize = 12

const filtering = computed(() => category.value !== '' || keyword.value !== '' || mine.value || brand.value !== '' || recommendedOnly.value)

const emptyText = computed(() => {
  if (recommendedOnly.value) return '还没有推荐内容，管理员可在分享详情中设为推荐'
  return filtering.value ? '没有找到匹配的分享' : '还没有分享，来发第一条吧'
})

async function loadBrands(): Promise<void> {
  try {
    brandOptions.value = await shareApi.listShareBrands()
  } catch {
    brandOptions.value = []
  }
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const data = await shareApi.listShares(
      page.value, pageSize,
      category.value || undefined,
      keyword.value || undefined,
      mine.value,
      brand.value || undefined,
      recommendedOnly.value,
    )
    items.value = data.items
    pages.value = data.pages
    total.value = data.total
  } catch (e) {
    error.value = e instanceof Error ? e.message : '加载失败'
  } finally {
    loading.value = false
  }
}

function switchCategory(value: string): void {
  category.value = value
  page.value = 1
  load()
}

function applySearch(): void {
  keyword.value = keywordInput.value.trim()
  page.value = 1
  load()
}

function clearSearch(): void {
  keywordInput.value = ''
  keyword.value = ''
  page.value = 1
  load()
}

function toggleMine(): void {
  mine.value = !mine.value
  page.value = 1
  load()
}

function switchBrand(value: string): void {
  brand.value = value
  page.value = 1
  load()
}

/** 右上角「推荐」入口：只看管理员推荐的内容 */
function toggleRecommendView(): void {
  recommendedOnly.value = !recommendedOnly.value
  page.value = 1
  load()
}

function resetFilters(): void {
  category.value = ''
  keywordInput.value = ''
  keyword.value = ''
  mine.value = false
  brand.value = ''
  recommendedOnly.value = false
  page.value = 1
  load()
}

function goPage(delta: number): void {
  const next = page.value + delta
  if (next < 1 || next > pages.value) return
  page.value = next
  load()
}

/* ---------- 详情 ---------- */
const detail = ref<ShareDetail | null>(null)
const detailLoading = ref(false)
const detailError = ref('')
const commentText = ref('')
const commentSubmitting = ref(false)

async function openDetail(post: SharePost): Promise<void> {
  detail.value = { post, comments: [] }
  detailLoading.value = true
  detailError.value = ''
  try {
    detail.value = await shareApi.getShare(post.id)
  } catch (e) {
    detailError.value = e instanceof Error ? e.message : '加载失败'
  } finally {
    detailLoading.value = false
  }
}

function closeDetail(): void {
  detail.value = null
  commentText.value = ''
}

const canDeletePost = computed(() => {
  if (!detail.value || !user.value) return false
  return user.value.userId === detail.value.post.userId || has('settings:manage')
})

/** 编辑仅限作者本人（管理员可删不可改他人内容） */
const canEditPost = computed(() => {
  if (!detail.value || !user.value) return false
  return user.value.userId === detail.value.post.userId
})

/** 推荐仅限管理员（settings:manage） */
const canRecommendPost = computed(() => {
  if (!detail.value || !user.value) return false
  return has('settings:manage')
})

const recommendSubmitting = ref(false)

async function toggleRecommendPost(): Promise<void> {
  if (!detail.value || !canRecommendPost.value) return
  const target = !detail.value.post.recommended
  recommendSubmitting.value = true
  try {
    const { recommended } = await shareApi.setShareRecommend(detail.value.post.id, target)
    detail.value.post.recommended = recommended
    detail.value.post.recommendTime = recommended ? new Date().toISOString() : null
    const inList = items.value.find((i) => i.id === detail.value!.post.id)
    if (inList) inList.recommended = recommended
    // 推荐视图下取消推荐后该帖应离开列表
    if (recommendedOnly.value) load()
  } catch (e) {
    detailError.value = e instanceof Error ? e.message : '操作失败'
  } finally {
    recommendSubmitting.value = false
  }
}

function canDeleteComment(commentUserId: number): boolean {
  if (!detail.value || !user.value) return false
  return (
    user.value.userId === commentUserId ||
    user.value.userId === detail.value.post.userId ||
    has('settings:manage')
  )
}

/** 未登录统一引导到登录页 */
function requireLogin(): boolean {
  if (isLoggedIn.value) return true
  window.location.hash = '#/login'
  return false
}

async function handleLike(): Promise<void> {
  if (!detail.value || !requireLogin()) return
  const post = detail.value.post
  try {
    const { liked } = await shareApi.toggleShareLike(post.id)
    post.liked = liked
    post.likeCount = Math.max(0, post.likeCount + (liked ? 1 : -1))
    const inList = items.value.find((i) => i.id === post.id)
    if (inList) {
      inList.liked = liked
      inList.likeCount = post.likeCount
    }
  } catch (e) {
    detailError.value = e instanceof Error ? e.message : '操作失败'
  }
}

async function submitComment(): Promise<void> {
  if (!detail.value || !requireLogin()) return
  const content = commentText.value.trim()
  if (!content) return
  commentSubmitting.value = true
  try {
    const comment = await shareApi.addShareComment(detail.value.post.id, content)
    detail.value.comments.push(comment)
    detail.value.post.commentCount += 1
    const inList = items.value.find((i) => i.id === detail.value!.post.id)
    if (inList) inList.commentCount = detail.value.post.commentCount
    commentText.value = ''
  } catch (e) {
    detailError.value = e instanceof Error ? e.message : '评论失败'
  } finally {
    commentSubmitting.value = false
  }
}

async function removeComment(commentId: number): Promise<void> {
  if (!detail.value) return
  if (!window.confirm('确定删除这条评论？')) return
  try {
    await shareApi.deleteShareComment(commentId)
    detail.value.comments = detail.value.comments.filter((c) => c.id !== commentId)
    detail.value.post.commentCount = Math.max(0, detail.value.post.commentCount - 1)
    const inList = items.value.find((i) => i.id === detail.value!.post.id)
    if (inList) inList.commentCount = detail.value.post.commentCount
  } catch (e) {
    detailError.value = e instanceof Error ? e.message : '删除失败'
  }
}

async function removePost(): Promise<void> {
  if (!detail.value) return
  if (!window.confirm('确定删除这条分享？删除后不可恢复。')) return
  try {
    await shareApi.deleteShare(detail.value.post.id)
    closeDetail()
    load()
  } catch (e) {
    detailError.value = e instanceof Error ? e.message : '删除失败'
  }
}

/* ---------- 发布 / 编辑 ---------- */
const publishOpen = ref(false)
const editingId = ref<number | null>(null)
const pubTitle = ref('')
const pubCategory = ref('daily')
const pubBrand = ref('')
const pubContent = ref('')
const pubImages = ref<string[]>([])
const pubUploading = ref(false)
const pubSubmitting = ref(false)
const pubError = ref('')
const fileInput = ref<HTMLInputElement | null>(null)

function openPublish(): void {
  if (!requireLogin()) return
  editingId.value = null
  pubTitle.value = ''
  pubCategory.value = 'daily'
  pubBrand.value = ''
  pubContent.value = ''
  pubImages.value = []
  pubError.value = ''
  publishOpen.value = true
}

/** 编辑自己的分享：复用发布浮层并预填原内容 */
function openEdit(): void {
  if (!detail.value || !canEditPost.value) return
  const p = detail.value.post
  editingId.value = p.id
  pubTitle.value = p.title
  pubCategory.value = p.category
  pubBrand.value = p.brand ?? ''
  pubContent.value = p.content
  pubImages.value = [...p.images]
  pubError.value = ''
  publishOpen.value = true
}

function closePublish(): void {
  publishOpen.value = false
}

async function onPickFiles(e: Event): Promise<void> {
  const input = e.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (!files.length) return
  const room = 9 - pubImages.value.length
  if (room <= 0) {
    pubError.value = '最多上传 9 张图片'
    return
  }
  pubUploading.value = true
  pubError.value = ''
  try {
    for (const file of files.slice(0, room)) {
      const { url } = await shareApi.uploadShareImage(file)
      pubImages.value.push(url)
    }
  } catch (err) {
    pubError.value = err instanceof Error ? err.message : '图片上传失败'
  } finally {
    pubUploading.value = false
  }
}

function removeImage(index: number): void {
  pubImages.value.splice(index, 1)
}

async function submitPost(): Promise<void> {
  if (!pubTitle.value.trim() || !pubContent.value.trim()) {
    pubError.value = '标题和正文都要填写'
    return
  }
  pubSubmitting.value = true
  pubError.value = ''
  const payload = {
    title: pubTitle.value.trim(),
    content: pubContent.value.trim(),
    images: pubImages.value,
    category: pubCategory.value,
    brand: pubBrand.value.trim() || undefined,
  }
  try {
    if (editingId.value != null) {
      const updated = await shareApi.updateShare(editingId.value, payload)
      if (detail.value && detail.value.post.id === updated.id) {
        detail.value.post = updated
      }
      closePublish()
      load()
      loadBrands()
    } else {
      await shareApi.createShare(payload)
      closePublish()
      resetFilters()
      loadBrands()
    }
  } catch (e) {
    pubError.value = e instanceof Error ? e.message : (editingId.value != null ? '保存失败' : '发布失败')
  } finally {
    pubSubmitting.value = false
  }
}

/* ---------- 通用 ---------- */
function formatTime(iso: string): string {
  if (!iso) return ''
  return iso.replace('T', ' ').slice(0, 16)
}

function excerpt(content: string): string {
  return content.length > 80 ? content.slice(0, 80) + '…' : content
}

function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    if (publishOpen.value) closePublish()
    else if (detail.value) closeDetail()
  }
}

onMounted(() => {
  load()
  loadBrands()
  document.addEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div class="share-page">
    <header class="top">
      <button class="back" @click="emit('back')">← 返回官网</button>
      <div class="top-title">
        <h1>日常分享</h1>
        <p>记录球场内外的生活碎片：美食、装备、球技与日常</p>
      </div>
      <div class="top-actions">
        <button
          class="btn recommend"
          :class="{ active: recommendedOnly }"
          :aria-pressed="recommendedOnly"
          @click="toggleRecommendView"
        >
          <svg viewBox="0 0 24 24" :fill="recommendedOnly ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.6l2.5 5.1 5.6.8-4 3.9.9 5.6-5-2.6-5 2.6.9-5.6-4-3.9 5.6-.8z" /></svg>
          推荐
        </button>
        <button class="btn publish" @click="openPublish">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg>
          发布分享
        </button>
      </div>
    </header>

    <div class="search-bar">
      <div class="search-box">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
        <input
          v-model="keywordInput"
          maxlength="50"
          placeholder="搜索标题或正文，如「奶茶」「球拍」"
          aria-label="搜索分享"
          @keyup.enter="applySearch"
        />
        <button v-if="keywordInput" class="search-clear" aria-label="清空搜索" @click="clearSearch">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>
      <button class="btn primary" @click="applySearch">搜索</button>
      <select
        v-if="brandOptions.length"
        v-model="brand"
        class="brand-select"
        aria-label="品牌筛选"
        @change="switchBrand(brand)"
      >
        <option value="">全部品牌</option>
        <option v-for="b in brandOptions" :key="b" :value="b">{{ b }}</option>
      </select>
      <button
        v-if="brandOptions.includes('霸王茶姬')"
        class="chip quick-brand"
        :class="{ active: brand === '霸王茶姬' }"
        :aria-pressed="brand === '霸王茶姬'"
        title="快速查找霸王茶姬"
        @click="switchBrand(brand === '霸王茶姬' ? '' : '霸王茶姬')"
      >霸王茶姬</button>
      <button
        v-if="isLoggedIn"
        class="chip mine-chip"
        :class="{ active: mine }"
        :aria-pressed="mine"
        @click="toggleMine"
      >只看我的</button>
    </div>

    <div class="chips" role="tablist" aria-label="分享分类">
      <button
        class="chip"
        :class="{ active: category === '' }"
        @click="switchCategory('')"
      >全部</button>
      <button
        v-for="c in shareApi.SHARE_CATEGORIES"
        :key="c.value"
        class="chip"
        :class="{ active: category === c.value }"
        @click="switchCategory(c.value)"
      >{{ c.label }}</button>
    </div>

    <!-- 骨架屏 -->
    <div v-if="loading" class="grid" aria-label="加载中">
      <div v-for="n in 6" :key="n" class="card sk-card">
        <div class="sk-cover"></div>
        <div class="sk-body">
          <div class="sk-line w70"></div>
          <div class="sk-line w90"></div>
          <div class="sk-line w40"></div>
        </div>
      </div>
    </div>

    <div v-else-if="error" class="state">
      <p>{{ error }}</p>
      <button class="btn primary" @click="load">重新加载</button>
    </div>

    <div v-else-if="items.length === 0" class="state">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class="state-ic"><path d="M4 5h16v12H8l-4 4z" /><path d="M8 9h8M8 12h5" /></svg>
      <p>{{ emptyText }}</p>
      <button v-if="filtering" class="btn" @click="resetFilters">清除筛选</button>
      <button v-else class="btn primary" @click="openPublish">发布分享</button>
    </div>

    <template v-else>
      <div class="grid">
        <article
          v-for="post in items"
          :key="post.id"
          class="card"
          tabindex="0"
          @click="openDetail(post)"
          @keydown.enter="openDetail(post)"
        >
          <div class="cover">
            <SmartImage v-if="post.images.length" :src="post.images[0]" :alt="post.title" />
            <div v-else class="cover-empty">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="M8 13.5c1.2 1.4 2.6 2.1 4 2.1s2.8-.7 4-2.1" /><path d="M9 9.5v.1M15 9.5v.1" /></svg>
            </div>
            <span class="cat-tag">{{ shareApi.categoryLabel(post.category) }}</span>
            <span v-if="post.brand" class="brand-tag">{{ post.brand }}</span>
            <span v-if="post.recommended" class="rec-wrap">
              <span v-if="post.recommendByName" class="rec-by">{{ post.recommendByName }}</span>
              <span class="rec-tag static">推荐</span>
            </span>
          </div>
          <div class="card-body">
            <h2 class="card-title">{{ post.title }}</h2>
            <p class="card-excerpt">{{ excerpt(post.content) }}</p>
            <div class="card-foot">
              <span class="author">
                <span class="avatar">{{ post.authorName.charAt(0) }}</span>
                {{ post.authorName }}
              </span>
              <span class="stats">
                <span class="stat" :class="{ liked: post.liked }">
                  <svg viewBox="0 0 24 24" :fill="post.liked ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20s-7-4.6-9-9c-1.2-2.7.6-6 3.5-6 2 0 3.4 1.2 5.5 3.4C14.1 6.2 15.5 5 17.5 5c2.9 0 4.7 3.3 3.5 6-2 4.4-9 9-9 9z" /></svg>
                  {{ post.likeCount }}
                </span>
                <span class="stat">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v12H8l-4 4z" /></svg>
                  {{ post.commentCount }}
                </span>
              </span>
            </div>
            <time class="card-time">{{ formatTime(post.createTime) }}</time>
          </div>
        </article>
      </div>

      <div class="pager">
        <button class="btn" :disabled="page <= 1" @click="goPage(-1)">上一页</button>
        <span class="pager-info">第 {{ page }} / {{ Math.max(1, pages) }} 页 · 共 {{ total }} 条</span>
        <button class="btn" :disabled="page >= pages" @click="goPage(1)">下一页</button>
      </div>
    </template>

    <!-- 详情浮层 -->
    <Teleport to="body">
      <div v-if="detail" class="mask" @click.self="closeDetail">
        <div class="panel" role="dialog" aria-modal="true" :aria-label="detail.post.title">
          <header class="panel-head">
            <span class="cat-tag static">{{ shareApi.categoryLabel(detail.post.category) }}</span>
            <span v-if="detail.post.brand" class="brand-tag static">{{ detail.post.brand }}</span>
            <span v-if="detail.post.recommended" class="rec-head">
              <span v-if="detail.post.recommendByName" class="rec-by">{{ detail.post.recommendByName }}</span>
              <span class="rec-tag static">推荐</span>
            </span>
            <h2>{{ detail.post.title }}</h2>
            <button class="icon-btn close" aria-label="关闭" @click="closeDetail">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </header>

          <div class="panel-meta">
            <span class="author">
              <span class="avatar">{{ detail.post.authorName.charAt(0) }}</span>
              {{ detail.post.authorName }}
            </span>
            <time>{{ formatTime(detail.post.createTime) }}</time>
          </div>

          <p v-if="detailError" class="form-error">{{ detailError }}</p>
          <LoadingSpinner v-if="detailLoading" :size="18" label="加载中" />

          <template v-else>
            <p class="panel-content">{{ detail.post.content }}</p>
            <div v-if="detail.post.images.length" class="panel-images">
              <SmartImage
                v-for="(img, i) in detail.post.images"
                :key="i"
                :src="img"
                :alt="detail.post.title + ' 图片' + (i + 1)"
              />
            </div>

            <div class="panel-actions">
              <button class="btn like-btn" :class="{ liked: detail.post.liked }" @click="handleLike">
                <svg viewBox="0 0 24 24" :fill="detail.post.liked ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20s-7-4.6-9-9c-1.2-2.7.6-6 3.5-6 2 0 3.4 1.2 5.5 3.4C14.1 6.2 15.5 5 17.5 5c2.9 0 4.7 3.3 3.5 6-2 4.4-9 9-9 9z" /></svg>
                {{ detail.post.liked ? '已赞' : '点赞' }} {{ detail.post.likeCount }}
              </button>
              <button v-if="canRecommendPost" class="btn recommend-btn" :class="{ active: detail.post.recommended }" :disabled="recommendSubmitting" @click="toggleRecommendPost">
                <svg viewBox="0 0 24 24" :fill="detail.post.recommended ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.6l2.5 5.1 5.6.8-4 3.9.9 5.6-5-2.6-5 2.6.9-5.6-4-3.9 5.6-.8z" /></svg>
                {{ detail.post.recommended ? '取消推荐' : '设为推荐' }}
              </button>
              <button v-if="canEditPost" class="btn" @click="openEdit">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16v4z" /><path d="M13.5 6.5l4 4" /></svg>
                编辑
              </button>
              <button v-if="canDeletePost" class="btn danger" @click="removePost">删除分享</button>
            </div>

            <section class="comments">
              <h3>评论 {{ detail.post.commentCount }}</h3>
              <p v-if="detail.comments.length === 0" class="comments-empty">还没有评论，说点什么吧</p>
              <div v-for="c in detail.comments" :key="c.id" class="comment">
                <span class="avatar">{{ c.authorName.charAt(0) }}</span>
                <div class="comment-main">
                  <div class="comment-head">
                    <strong>{{ c.authorName }}</strong>
                    <time>{{ formatTime(c.createTime) }}</time>
                    <button
                      v-if="canDeleteComment(c.userId)"
                      class="comment-del"
                      @click="removeComment(c.id)"
                    >删除</button>
                  </div>
                  <p>{{ c.content }}</p>
                </div>
              </div>

              <div class="comment-box">
                <input
                  v-model="commentText"
                  class="comment-input"
                  maxlength="500"
                  :placeholder="isLoggedIn ? '写下你的评论…' : '登录后参与评论'"
                  @keyup.enter="submitComment"
                />
                <button class="btn primary" :disabled="commentSubmitting || !commentText.trim()" @click="submitComment">
                  <LoadingSpinner v-if="commentSubmitting" :size="12" light label="" />
                  发送
                </button>
              </div>
            </section>
          </template>
        </div>
      </div>
    </Teleport>

    <!-- 发布浮层 -->
    <Teleport to="body">
      <div v-if="publishOpen" class="mask" @click.self="closePublish">
        <div class="panel" role="dialog" aria-modal="true" :aria-label="editingId != null ? '编辑分享' : '发布分享'">
          <header class="panel-head">
            <h2>{{ editingId != null ? '编辑分享' : '发布分享' }}</h2>
            <button class="icon-btn close" aria-label="关闭" @click="closePublish">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </header>

          <div class="form">
            <label class="field">
              <span>标题</span>
              <input v-model="pubTitle" maxlength="100" placeholder="一句话说清这条分享" />
            </label>
            <label class="field">
              <span>分类</span>
              <select v-model="pubCategory">
                <option v-for="c in shareApi.SHARE_CATEGORIES" :key="c.value" :value="c.value">{{ c.label }}</option>
              </select>
            </label>
            <label class="field">
              <span>品牌（可选，用于品牌筛选）</span>
              <input v-model="pubBrand" maxlength="50" list="brand-options" placeholder="如：霸王茶姬、尤尼克斯" />
              <datalist id="brand-options">
                <option v-for="b in brandOptions" :key="b" :value="b" />
              </datalist>
            </label>
            <label class="field">
              <span>正文</span>
              <textarea v-model="pubContent" rows="6" maxlength="5000" placeholder="展开说说：推荐原因、点单攻略、使用体验…"></textarea>
            </label>

            <div class="field">
              <span>图片（最多 9 张）</span>
              <div class="pub-images">
                <div v-for="(img, i) in pubImages" :key="img" class="pub-thumb">
                  <SmartImage :src="img" alt="已上传图片" />
                  <button class="thumb-del" aria-label="移除图片" @click="removeImage(i)">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
                  </button>
                </div>
                <button
                  v-if="pubImages.length < 9"
                  class="pub-add"
                  :disabled="pubUploading"
                  @click="fileInput?.click()"
                >
                  <LoadingSpinner v-if="pubUploading" :size="16" label="" />
                  <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg>
                </button>
                <input
                  ref="fileInput"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  multiple
                  hidden
                  @change="onPickFiles"
                />
              </div>
            </div>

            <p v-if="pubError" class="form-error">{{ pubError }}</p>
            <div class="form-foot">
              <button class="btn" @click="closePublish">取消</button>
              <button class="btn primary" :disabled="pubSubmitting || pubUploading" @click="submitPost">
                <LoadingSpinner v-if="pubSubmitting" :size="12" light label="" />
                {{ editingId != null ? '保存' : '发布' }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.share-page { min-height: 100vh; background: var(--bg, #faf7f0); padding: 24px 28px 48px; max-width: 1080px; margin: 0 auto; }
.top { display: flex; align-items: flex-start; gap: 16px; margin-bottom: 18px; }
.top-title { flex: 1; }
.top h1 { font-size: 22px; font-weight: 700; color: var(--text, #1a2e2a); margin: 0; }
.top-title p { margin: 4px 0 0; font-size: 13px; color: var(--text-muted, #5a726d); }
.back { background: none; border: none; color: var(--primary, #14665b); font-size: 14px; cursor: pointer; padding: 4px 0; white-space: nowrap; }
.back:hover { color: #0e4a43; }

.btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; border: none; border-radius: 8px; padding: 8px 14px; cursor: pointer; font-family: inherit; font-size: 13px; font-weight: 600; background: #e3e8e6; color: var(--text, #1a2e2a); transition: background .2s, transform .1s; }
.btn:hover:not(:disabled) { background: #d3dad7; }
.btn.primary { background: var(--primary, #14665b); color: #fff; }
.btn.primary:hover:not(:disabled) { background: #0e5249; }
.btn.publish { background: var(--accent, #e5c84b); color: var(--text, #1a2e2a); }
.btn.publish:hover:not(:disabled) { background: #d9bb35; }
.btn.publish svg { width: 15px; height: 15px; }
.top-actions { display: flex; align-items: center; gap: 10px; flex-shrink: 0; }
.btn.recommend { background: #fff; border: 1px solid var(--border, #e3e8e6); color: var(--text-muted, #5a726d); }
.btn.recommend:hover:not(:disabled) { border-color: var(--accent, #e5c84b); color: var(--text, #1a2e2a); background: #fff; }
.btn.recommend.active { background: var(--accent, #e5c84b); border-color: var(--accent, #e5c84b); color: var(--text, #1a2e2a); }
.btn.recommend svg { width: 15px; height: 15px; }
.recommend-btn.active { background: rgba(229, 200, 75, .3); color: var(--text, #1a2e2a); }
.rec-tag { position: absolute; right: 10px; top: 10px; background: rgba(229, 200, 75, .95); color: var(--text, #1a2e2a); font-size: 11px; font-weight: 700; padding: 3px 10px; border-radius: 999px; }
.rec-tag.static { position: static; flex-shrink: 0; }
.rec-wrap { position: absolute; right: 10px; top: 10px; display: flex; align-items: center; gap: 6px; }
.rec-head { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
.rec-by { background: rgba(26, 46, 42, .78); color: #FFFDF8; font-size: 11px; font-weight: 600; padding: 3px 10px; border-radius: 999px; max-width: 96px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.btn.danger { background: rgba(160, 82, 45, .1); color: #a0522d; }
.btn.danger:hover:not(:disabled) { background: rgba(160, 82, 45, .18); }
.btn:disabled { opacity: .55; cursor: not-allowed; }
.btn:active:not(:disabled) { transform: scale(.97); }

.chips { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 18px; }

.search-bar { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 12px; }
.search-box { flex: 1; min-width: 200px; display: flex; align-items: center; gap: 8px; background: #fff; border: 1px solid var(--border, #e3e8e6); border-radius: 999px; padding: 7px 14px; color: var(--text-muted, #5a726d); transition: border-color .15s, box-shadow .15s; }
.search-box:focus-within { border-color: var(--primary, #14665b); box-shadow: 0 0 0 3px rgba(20, 102, 91, .12); }
.search-box > svg { width: 15px; height: 15px; flex-shrink: 0; }
.search-box input { flex: 1; min-width: 0; border: none; outline: none; background: transparent; font-family: inherit; font-size: 13px; color: var(--text, #1a2e2a); }
.search-clear { border: none; background: none; cursor: pointer; color: var(--text-muted, #5a726d); display: inline-flex; padding: 2px; border-radius: 50%; }
.search-clear:hover { color: var(--text, #1a2e2a); }
.search-clear svg { width: 13px; height: 13px; }
.mine-chip { flex-shrink: 0; }
.quick-brand { flex-shrink: 0; border-color: var(--primary, #14665b); color: var(--primary, #14665b); font-weight: 600; }
.brand-select { border: 1px solid var(--border, #e3e8e6); background: #fff; color: var(--text, #1a2e2a); border-radius: 999px; padding: 7px 14px; font-family: inherit; font-size: 13px; cursor: pointer; max-width: 180px; }
.brand-select:focus { outline: none; border-color: var(--primary, #14665b); box-shadow: 0 0 0 3px rgba(20, 102, 91, .12); }
.brand-tag { position: absolute; left: 10px; top: 36px; background: rgba(229, 200, 75, .92); color: var(--text, #1a2e2a); font-size: 11px; font-weight: 600; padding: 3px 10px; border-radius: 999px; max-width: calc(100% - 20px); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.brand-tag.static { position: static; flex-shrink: 0; }
.panel-actions .btn svg { width: 14px; height: 14px; }
.chip { border: 1px solid var(--border, #e3e8e6); background: #fff; color: var(--text-muted, #5a726d); border-radius: 999px; padding: 6px 16px; font-family: inherit; font-size: 13px; cursor: pointer; transition: all .15s; }
.chip:hover { border-color: var(--primary, #14665b); color: var(--primary, #14665b); }
.chip.active { background: var(--primary, #14665b); border-color: var(--primary, #14665b); color: #fff; font-weight: 600; }

.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; }
.card { background: #fff; border-radius: 14px; overflow: hidden; box-shadow: 0 2px 8px rgba(20, 102, 91, .08); cursor: pointer; transition: transform .18s, box-shadow .18s; display: flex; flex-direction: column; }
.card:hover { transform: translateY(-3px); box-shadow: 0 8px 20px rgba(20, 102, 91, .14); }
.card:focus-visible { outline: 2px solid var(--primary, #14665b); outline-offset: 2px; }
.cover { position: relative; aspect-ratio: 4 / 3; background: #eef6f3; }
.cover :deep(img) { width: 100%; height: 100%; object-fit: cover; display: block; }
.cover-empty { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; color: #9db8b1; }
.cover-empty svg { width: 44px; height: 44px; }
.cat-tag { position: absolute; left: 10px; top: 10px; background: rgba(20, 102, 91, .88); color: #fff; font-size: 11px; font-weight: 600; padding: 3px 10px; border-radius: 999px; }
.cat-tag.static { position: static; flex-shrink: 0; }
.card-body { padding: 12px 14px 14px; display: flex; flex-direction: column; gap: 8px; flex: 1; }
.card-title { margin: 0; font-size: 15px; font-weight: 700; color: var(--text, #1a2e2a); line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; }
.card-excerpt { margin: 0; font-size: 13px; color: var(--text-muted, #5a726d); line-height: 1.6; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.card-foot { display: flex; align-items: center; justify-content: space-between; margin-top: auto; }
.author { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--text, #1a2e2a); font-weight: 600; min-width: 0; }
.avatar { display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; border-radius: 50%; background: var(--primary, #14665b); color: #fff; font-size: 11px; font-weight: 700; flex-shrink: 0; }
.stats { display: inline-flex; gap: 10px; }
.stat { display: inline-flex; align-items: center; gap: 3px; font-size: 12px; color: var(--text-muted, #5a726d); font-variant-numeric: tabular-nums; }
.stat svg { width: 14px; height: 14px; }
.stat.liked { color: #c0392b; }
.card-time { font-size: 11px; color: #9ab0aa; }

.state { text-align: center; padding: 64px 20px; color: var(--text-muted, #5a726d); display: flex; flex-direction: column; align-items: center; gap: 14px; }
.state-ic { width: 48px; height: 48px; color: #9db8b1; }
.state p { margin: 0; }

.pager { display: flex; align-items: center; justify-content: center; gap: 16px; margin-top: 24px; }
.pager-info { font-size: 13px; color: var(--text-muted, #5a726d); font-variant-numeric: tabular-nums; }

/* 骨架屏 */
.sk-card { cursor: default; }
.sk-cover { aspect-ratio: 4 / 3; background: linear-gradient(90deg, #eef2f0 25%, #f7faf8 50%, #eef2f0 75%); background-size: 200% 100%; animation: sk 1.4s infinite; }
.sk-body { padding: 14px; display: flex; flex-direction: column; gap: 10px; }
.sk-line { height: 12px; border-radius: 6px; background: linear-gradient(90deg, #eef2f0 25%, #f7faf8 50%, #eef2f0 75%); background-size: 200% 100%; animation: sk 1.4s infinite; }
.w70 { width: 70%; } .w90 { width: 90%; } .w40 { width: 40%; }
@keyframes sk { from { background-position: 200% 0; } to { background-position: -200% 0; } }

/* 浮层 */
.mask { position: fixed; inset: 0; background: rgba(26, 46, 42, .45); z-index: 400; display: flex; align-items: flex-start; justify-content: center; padding: 40px 16px; overflow-y: auto; }
.panel { background: #fff; border-radius: 16px; width: min(680px, 100%); padding: 22px 24px 24px; box-shadow: 0 16px 48px rgba(20, 102, 91, .25); animation: pop .18s ease-out; }
@keyframes pop { from { transform: translateY(10px); opacity: 0; } to { transform: none; opacity: 1; } }
.panel-head { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.panel-head h2 { margin: 0; font-size: 18px; font-weight: 700; color: var(--text, #1a2e2a); flex: 1; line-height: 1.4; }
.icon-btn { border: none; background: transparent; cursor: pointer; color: var(--text-muted, #5a726d); padding: 6px; border-radius: 8px; display: inline-flex; }
.icon-btn:hover { background: #f0efea; color: var(--text, #1a2e2a); }
.icon-btn svg { width: 18px; height: 18px; }
.panel-meta { display: flex; align-items: center; justify-content: space-between; font-size: 12px; color: var(--text-muted, #5a726d); margin-bottom: 12px; }
.panel-content { margin: 0 0 14px; font-size: 14px; line-height: 1.8; color: var(--text, #1a2e2a); white-space: pre-wrap; word-break: break-word; }
.panel-images { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 14px; }
.panel-images :deep(img) { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 10px; display: block; }
.panel-actions { display: flex; gap: 10px; margin-bottom: 18px; }
.like-btn svg { width: 15px; height: 15px; }
.like-btn.liked { background: rgba(192, 57, 43, .1); color: #c0392b; }

.comments h3 { margin: 0 0 10px; font-size: 14px; color: var(--text, #1a2e2a); }
.comments-empty { font-size: 13px; color: var(--text-muted, #5a726d); margin: 0 0 12px; }
.comment { display: flex; gap: 10px; padding: 10px 0; border-top: 1px solid #f0efea; }
.comment-main { flex: 1; min-width: 0; }
.comment-head { display: flex; align-items: center; gap: 8px; font-size: 12px; }
.comment-head strong { color: var(--text, #1a2e2a); font-size: 13px; }
.comment-head time { color: #9ab0aa; }
.comment-del { margin-left: auto; border: none; background: none; color: #a0522d; font-size: 12px; cursor: pointer; padding: 2px 4px; }
.comment-del:hover { text-decoration: underline; }
.comment-main p { margin: 4px 0 0; font-size: 13px; line-height: 1.6; color: var(--text, #1a2e2a); white-space: pre-wrap; word-break: break-word; }
.comment-box { display: flex; gap: 8px; margin-top: 12px; }
.comment-input { flex: 1; padding: 9px 12px; border: 1px solid var(--border, #e3e8e6); border-radius: 8px; font-family: inherit; font-size: 13px; color: var(--text, #1a2e2a); }
.comment-input:focus { outline: none; border-color: var(--primary, #14665b); box-shadow: 0 0 0 3px rgba(20, 102, 91, .12); }

/* 发布表单 */
.form { display: flex; flex-direction: column; gap: 14px; }
.field { display: flex; flex-direction: column; gap: 6px; font-size: 13px; font-weight: 600; color: var(--text, #1a2e2a); }
.field input, .field select, .field textarea { padding: 9px 12px; border: 1px solid var(--border, #e3e8e6); border-radius: 8px; font-family: inherit; font-size: 14px; font-weight: 400; color: var(--text, #1a2e2a); background: #fff; resize: vertical; }
.field input:focus, .field select:focus, .field textarea:focus { outline: none; border-color: var(--primary, #14665b); box-shadow: 0 0 0 3px rgba(20, 102, 91, .12); }
.pub-images { display: flex; flex-wrap: wrap; gap: 8px; }
.pub-thumb { position: relative; width: 84px; height: 84px; }
.pub-thumb :deep(img) { width: 100%; height: 100%; object-fit: cover; border-radius: 10px; display: block; }
.thumb-del { position: absolute; right: -6px; top: -6px; width: 20px; height: 20px; border-radius: 50%; border: none; background: #a0522d; color: #fff; cursor: pointer; display: flex; align-items: center; justify-content: center; }
.thumb-del svg { width: 11px; height: 11px; }
.pub-add { width: 84px; height: 84px; border: 1.5px dashed var(--border, #c9d6d2); border-radius: 10px; background: #fafcfb; color: var(--text-muted, #5a726d); cursor: pointer; display: flex; align-items: center; justify-content: center; }
.pub-add:hover:not(:disabled) { border-color: var(--primary, #14665b); color: var(--primary, #14665b); }
.pub-add svg { width: 22px; height: 22px; }
.pub-add:disabled { cursor: wait; }
.form-error { margin: 0; font-size: 13px; color: #a0522d; }
.form-foot { display: flex; justify-content: flex-end; gap: 10px; }

.btn:focus-visible, .chip:focus-visible, .back:focus-visible, .icon-btn:focus-visible, .comment-del:focus-visible, .pub-add:focus-visible, .thumb-del:focus-visible, .search-clear:focus-visible { outline: 2px solid var(--primary, #14665b); outline-offset: 2px; }

@media (max-width: 900px) {
  .grid { grid-template-columns: repeat(2, 1fr); }
}
@media (max-width: 640px) {
  .share-page { padding: 16px 14px 40px; }
  .top { flex-wrap: wrap; }
  .top-title { flex-basis: 100%; order: 3; }
  .top-actions { margin-left: auto; }
  .btn.publish { margin-left: 0; }
  .mask { padding: 16px 10px; }
  .panel { padding: 18px 16px 20px; }
  .panel-images { grid-template-columns: repeat(2, 1fr); }
}
@media (max-width: 420px) {
  .grid { grid-template-columns: 1fr; }
}
@media (prefers-reduced-motion: reduce) {
  .card, .btn, .chip, .panel { transition: none; animation: none; }
  .sk-cover, .sk-line { animation: none; }
}
</style>