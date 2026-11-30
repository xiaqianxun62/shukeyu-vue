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

/** 上传自定义装备图片，返回可公开访问的 /uploads/xxx URL */
export function uploadUserGearPhoto(file: File): Promise<string> {
  return uploadFile<string>('/user-gear/upload-photo', file)
}
