/**
 * 日常分享 API：列表 / 详情公开，发布 / 点赞 / 评论需登录。
 * 后端 ShareController（/shares），统一 ApiResponse 解包见 http.ts。
 */
import { request, uploadFile } from './http'

export interface SharePost {
  id: number
  userId: number
  authorName: string
  authorAvatar: string | null
  title: string
  content: string
  images: string[]
  category: string
  brand: string | null
  recommended: boolean
  recommendTime: string | null
  recommendBy: number | null
  recommendByName: string | null
  likeCount: number
  commentCount: number
  liked: boolean
  createTime: string
}

export interface ShareComment {
  id: number
  postId: number
  userId: number
  authorName: string
  authorAvatar: string | null
  content: string
  createTime: string
}

export interface SharePostPage {
  items: SharePost[]
  page: number
  pageSize: number
  total: number
  pages: number
}

export interface ShareDetail {
  post: SharePost
  comments: ShareComment[]
}

export interface SharePostPayload {
  title: string
  content: string
  images?: string[]
  category?: string
  brand?: string
}

/** 分类字典：与后端 V56 迁移 / ShareService.CATEGORIES 保持一致 */
export const SHARE_CATEGORIES: { value: string; label: string }[] = [
  { value: 'daily', label: '日常' },
  { value: 'food', label: '美食' },
  { value: 'gear', label: '装备' },
  { value: 'skill', label: '球技' },
  { value: 'other', label: '其他' },
]

export function categoryLabel(value: string): string {
  return SHARE_CATEGORIES.find((c) => c.value === value)?.label ?? '其他'
}

export function listShares(
  page = 1,
  pageSize = 12,
  category?: string,
  keyword?: string,
  mine = false,
  brand?: string,
  recommended = false,
): Promise<SharePostPage> {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
  if (category) params.set('category', category)
  if (keyword) params.set('keyword', keyword)
  if (mine) params.set('mine', 'true')
  if (brand) params.set('brand', brand)
  if (recommended) params.set('recommended', 'true')
  return request<SharePostPage>(`/shares?${params.toString()}`)
}

/** 品牌清单（去重），供品牌筛选下拉 */
export function listShareBrands(): Promise<string[]> {
  return request<string[]>('/shares/brands')
}

export function getShare(id: number): Promise<ShareDetail> {
  return request<ShareDetail>(`/shares/${id}`)
}

export function createShare(payload: SharePostPayload): Promise<SharePost> {
  return request<SharePost>('/shares', { method: 'POST', body: payload })
}

export function updateShare(id: number, payload: SharePostPayload): Promise<SharePost> {
  return request<SharePost>(`/shares/${id}`, { method: 'PUT', body: payload })
}

export function deleteShare(id: number): Promise<void> {
  return request<void>(`/shares/${id}`, { method: 'DELETE' })
}

export function toggleShareLike(id: number): Promise<{ liked: boolean }> {
  return request<{ liked: boolean }>(`/shares/${id}/like`, { method: 'POST' })
}

/** 管理员推荐 / 取消推荐（settings:manage） */
export function setShareRecommend(id: number, recommended: boolean): Promise<{ recommended: boolean }> {
  return request<{ recommended: boolean }>(`/shares/${id}/recommend`, { method: 'POST', body: { recommended } })
}

export function addShareComment(id: number, content: string): Promise<ShareComment> {
  return request<ShareComment>(`/shares/${id}/comments`, { method: 'POST', body: { content } })
}

export function deleteShareComment(commentId: number): Promise<void> {
  return request<void>(`/shares/comments/${commentId}`, { method: 'DELETE' })
}

export function uploadShareImage(file: File): Promise<{ url: string }> {
  return uploadFile<{ url: string }>('/shares/upload', file)
}