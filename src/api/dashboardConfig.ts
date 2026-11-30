import { request } from './http'

/** 看板显示配置（数据落库，GET 公开、PUT 仅管理员） */
export interface DashboardBucket {
  /** 后端返回时有值；提交时可省略（后端整体覆盖） */
  id?: number
  label: string
  /** 下限（含），null=无下限 */
  minRating: number | null
  /** 上限（含），null=无上限；min=max 即精确值 */
  maxRating: number | null
  sort?: number
}

export interface DashboardConfig {
  showUsers: boolean
  showGames: boolean
  showMatches: boolean
  showRegistrations: boolean
  showLast7: boolean
  showRating: boolean
  buckets: DashboardBucket[]
}

export function getDashboardConfig(): Promise<DashboardConfig> {
  return request<DashboardConfig>('/dashboard-config')
}

export function updateDashboardConfig(patch: Partial<DashboardConfig>): Promise<DashboardConfig> {
  return request<DashboardConfig>('/dashboard-config', { method: 'PUT', body: patch })
}
