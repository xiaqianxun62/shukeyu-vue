import { request, uploadFile } from './http'

/** 我的装备墙条目：登录用户自己维护的装备网格 */
export interface UserGearItem {
  id: number
  userId: number
  category: string
  name: string
  brand?: string | null
  model?: string | null
  description?: string | null
  price?: string | null
  link?: string | null
  /** 图片 URL，换行分隔（/uploads/xxx） */
  photos?: string | null
  /** library=从装备库选择 / custom=自定义上传 */
  source: string
  sourceGearId?: number | null
  sort: number
  createTime?: string
  updateTime?: string
}

export interface UserGearPayload {
  category: string
  name: string
  brand?: string
  model?: string
  description?: string
  price?: string
  link?: string
  photos?: string
  source?: string
  sourceGearId?: number | null
  sort?: number
}

/** 首页公开展示的球友装备条目（只展示带图片的装备） */
export interface PublicUserGearItem {
  id: number
  userId: number
  ownerName: string
  ownerAvatar?: string | null
  category: string
  name: string
  brand?: string | null
  model?: string | null
  description?: string | null
  price?: string | null
  link?: string | null
  photos?: string | null
  source: string
  createTime?: string
}

export interface PublicUserGearPage {
  items: PublicUserGearItem[]
  page: number
  pageSize: number
  total: number
  pages: number
}

/** 首页球友装备墙：公开分页，一页 8 件 */
export function listPublicUserGear(page = 1, pageSize = 8): Promise<PublicUserGearPage> {
  return request<PublicUserGearPage>(`/user-gear/public?page=${page}&pageSize=${pageSize}`)
}

/** 当前登录用户的全部装备（全部接口需登录） */
export function listUserGear(): Promise<UserGearItem[]> {
  return request<UserGearItem[]>('/user-gear')
}

export function createUserGear(payload: UserGearPayload): Promise<UserGearItem> {
  return request<UserGearItem>('/user-gear', { method: 'POST', body: payload })
}

export function updateUserGear(id: number, payload: UserGearPayload): Promise<UserGearItem> {
  return request<UserGearItem>(`/user-gear/${id}`, { method: 'PUT', body: payload })
}

export function deleteUserGear(id: number): Promise<void> {
  return request<void>(`/user-gear/${id}`, { method: 'DELETE' })
}

/** 同一分类内按传入的完整有序 ID 列表重排 */
export function reorderUserGear(ids: number[]): Promise<void> {
  return request<void>('/user-gear/reorder', { method: 'PUT', body: { ids } })
}

/** 我的实拍图库条目：上传后可被选图弹层回填到任意槽位 */
export interface UserGearPhoto {
  id: number
  userId: number
  /** 图片 URL（/uploads/xxx） */
  url: string
  createTime?: string
}

/** 我的实拍图库列表 */
export function listUserGearPhotos(): Promise<UserGearPhoto[]> {
  return request<UserGearPhoto[]>('/user-gear/photos')
}

/** 上传实拍图到图库，返回入库后的图片记录 */
export function uploadUserGearPhoto(file: File): Promise<UserGearPhoto> {
  return uploadFile<UserGearPhoto>('/user-gear/photos/upload', file)
}

/** 从图库删除实拍图 */
export function deleteUserGearPhoto(id: number): Promise<void> {
  return request<void>(`/user-gear/photos/${id}`, { method: 'DELETE' })
}
