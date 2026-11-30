import { request } from './http'

/** 球友装备展示条目（球拍/球鞋/球线/手胶/球包等） */
export interface GearItem {
  id: number
  category: string
  name: string
  brand?: string | null
  model?: string | null
  description?: string | null
  price?: string | null
  link?: string | null
  /** 图片 URL，换行分隔（/uploads/xxx） */
  photos?: string | null
  sort: number
  /** 便当盒卡片尺寸：1x1 / 2x1 / 2x2 */
  tileSize?: string
  /** 1=展示 0=隐藏 */
  enabled: number
  createdBy?: number | null
  createTime?: string
  updateTime?: string
}

export interface GearPayload {
  category: string
  name: string
  brand?: string
  model?: string
  description?: string
  price?: string
  link?: string
  photos?: string
  sort?: number
  tileSize?: string
  enabled?: number
}

/** 公开：仅展示中的装备；keyword/category 用于「我的装备墙」图片选择器搜索 */
export function listGearItems(keyword = '', category = ''): Promise<GearItem[]> {
  const params: string[] = []
  if (keyword.trim()) params.push(`keyword=${encodeURIComponent(keyword.trim())}`)
  if (category.trim()) params.push(`category=${encodeURIComponent(category.trim())}`)
  const query = params.length ? `?${params.join('&')}` : ''
  return request<GearItem[]>(`/gear-items${query}`)
}

/** 管理：含隐藏条目，需 settings:manage */
export function listGearItemsForManage(): Promise<GearItem[]> {
  return request<GearItem[]>('/gear-items/manage')
}

export function getGearItem(id: number): Promise<GearItem> {
  return request<GearItem>(`/gear-items/${id}`)
}

export function createGearItem(payload: GearPayload): Promise<GearItem> {
  return request<GearItem>('/gear-items', { method: 'POST', body: payload })
}

export function updateGearItem(id: number, payload: GearPayload): Promise<GearItem> {
  return request<GearItem>(`/gear-items/${id}`, { method: 'PUT', body: payload })
}

export function deleteGearItem(id: number): Promise<void> {
  return request<void>(`/gear-items/${id}`, { method: 'DELETE' })
}

/** 前端展示推荐分类顺序（未在列表里的分类排在后面） */
export const GEAR_CATEGORY_ORDER = ['球拍', '球鞋', '球线', '手胶', '球包']

/** 按推荐分类顺序分组 */
export function groupByCategory(items: GearItem[]): { category: string; items: GearItem[] }[] {
  const groups = new Map<string, GearItem[]>()
  for (const item of items) {
    const key = item.category?.trim() || '其他'
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(item)
  }
  return [...groups.entries()]
    .sort(([a], [b]) => {
      const ia = GEAR_CATEGORY_ORDER.indexOf(a)
      const ib = GEAR_CATEGORY_ORDER.indexOf(b)
      return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib)
    })
    .map(([category, list]) => ({ category, items: list }))
}
