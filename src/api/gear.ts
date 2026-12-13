import { request } from './http'

/** 球友装备展示条目（球拍/球鞋/球线/手胶/球包等） */
export interface GearItem {
  id: number
  category: string
  name: string
  brand?: string | null
  model?: string | null
  /** 商品代码 / 官方货号，批量导入去重键 */
  skuCode?: string | null
  /** 系列，如「天斧系列」 */
  series?: string | null
  /** 产地，如「日本制造」 */
  originPlace?: string | null
  description?: string | null
  price?: string | null
  link?: string | null
  /** 图片 URL，换行分隔（/uploads/xxx） */
  photos?: string | null
  /** 3D 模型 URL（glb/gltf），为空时前端回退到图片展示 */
  modelUrl?: string | null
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
  skuCode?: string
  series?: string
  originPlace?: string
  description?: string
  price?: string
  link?: string
  photos?: string
  modelUrl?: string
  sort?: number
  tileSize?: string
  enabled?: number
}

/** 分类 + 该分类在架数量（装备墙分类标签用，由后端一次给全） */
export interface GearCategoryCount {
  category: string
  count: number
}

/** 装备墙分页结果 */
export interface GearPage {
  items: GearItem[]
  categories: GearCategoryCount[]
  total: number
  page: number
  pageSize: number
  pages: number
  hasMore: boolean
}

/**
 * 公开：装备墙分页列表，默认每页 12 件（4 列 × 3 行）。
 *
 * 745 件一次全下既拖首屏也没法画页码，所以列表按页取；
 * 分类标签跟着同一份响应下发，切标签时带 category 重新请求即可。
 */
export function listGearItemsPage(params: {
  page?: number
  pageSize?: number
  keyword?: string
  category?: string
} = {}): Promise<GearPage> {
  const query: string[] = []
  query.push(`page=${params.page && params.page > 0 ? params.page : 1}`)
  query.push(`pageSize=${params.pageSize && params.pageSize > 0 ? params.pageSize : 12}`)
  if (params.keyword?.trim()) query.push(`keyword=${encodeURIComponent(params.keyword.trim())}`)
  if (params.category?.trim()) query.push(`category=${encodeURIComponent(params.category.trim())}`)
  return request<GearPage>(`/gear-items/page?${query.join('&')}`)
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

export interface GearImportItemPayload {
  category?: string | null
  name?: string | null
  brand?: string | null
  model?: string | null
  skuCode?: string | null
  series?: string | null
  originPlace?: string | null
  description?: string | null
  price?: string | null
  link?: string | null
  photoUrl?: string | null
}

export interface GearImportResult {
  total: number
  created: number
  updated: number
  skipped: number
  failed: number
  failures: { index: number; name: string | null; reason: string }[]
}

/** 管理：批量导入装备 JSON，overwrite=true 时按货号覆盖已存在条目 */
export function importGearItems(
  items: GearImportItemPayload[],
  overwrite = true,
): Promise<GearImportResult> {
  return request<GearImportResult>(`/gear-items/import?overwrite=${overwrite}`, {
    method: 'POST',
    body: items,
  })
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

/** 管理：批量回填装备 3D 模型 URL，items 为 { id/skuCode, modelUrl } 数组 */
export function batchUpdateGearModelUrls(
  items: { id?: number; skuCode?: string; modelUrl: string }[],
): Promise<{ updated: number; skipped: number; failed: number; failures: string[] }> {
  return request('/gear-items/batch-model-urls', { method: 'POST', body: items })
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
