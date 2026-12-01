import { request } from './http'

export type FeeCategory = 'DUES' | 'GAME'

export interface FeePlan {
  id: number
  name: string
  amount: number
  periodStart: string
  periodEnd: string
  remark: string | null
  enabled: number
  totalCount: number
  paidCount: number
  unpaidCount: number
  paidAmount: number
  unpaidAmount: number
}

export interface FeePlanForm {
  name: string
  amount: number
  periodStart: string
  periodEnd: string
  remark?: string
  enabled?: number
}

export interface FeeRecordItem {
  id: number
  userId: number
  userName: string | null
  category: FeeCategory
  planId: number | null
  gameId: number | null
  title: string
  amount: number
  /** 0 未缴 1 已缴 */
  status: number
  paidMethod: string | null
  paidTime: string | null
  remark: string | null
  createTime: string | null
  mine: boolean
}

export interface BillRun {
  created: number
  skipped: number
  total: number
  /** 没有认证会员时退回全体用户 */
  fallbackAllMembers: boolean
}

export interface FeeSummary {
  unpaidAmount: number
  paidAmount: number
  unpaidCount: number
  paidCount: number
  memberCount: number
  debtors: { userId: number; userName: string | null; count: number; amount: number }[]
}

export function fetchPlans(): Promise<FeePlan[]> {
  return request<FeePlan[]>('/fees/plans')
}

export function createPlan(payload: FeePlanForm): Promise<FeePlan> {
  return request<FeePlan>('/fees/plans', { method: 'POST', body: payload })
}

export function updatePlan(id: number, payload: FeePlanForm): Promise<FeePlan> {
  return request<FeePlan>(`/fees/plans/${id}`, { method: 'PUT', body: payload })
}

export function deletePlan(id: number): Promise<void> {
  return request<void>(`/fees/plans/${id}`, { method: 'DELETE' })
}

/** 按方案给在册会员批量出单（已生成过的跳过） */
export function generateBills(id: number): Promise<BillRun> {
  return request<BillRun>(`/fees/plans/${id}/bills`, { method: 'POST' })
}

export function fetchRecords(params: {
  status?: number
  category?: FeeCategory
  keyword?: string
} = {}): Promise<FeeRecordItem[]> {
  const qs = new URLSearchParams()
  if (params.status !== undefined) qs.set('status', String(params.status))
  if (params.category) qs.set('category', params.category)
  if (params.keyword) qs.set('keyword', params.keyword)
  const query = qs.toString()
  return request<FeeRecordItem[]>(`/fees/records${query ? `?${query}` : ''}`)
}

export function fetchMine(): Promise<FeeRecordItem[]> {
  return request<FeeRecordItem[]>('/fees/mine')
}

export function payRecord(id: number, method: string): Promise<FeeRecordItem> {
  const qs = new URLSearchParams({ method })
  return request<FeeRecordItem>(`/fees/records/${id}/pay?${qs.toString()}`, { method: 'PUT' })
}

export function unpayRecord(id: number): Promise<void> {
  return request<void>(`/fees/records/${id}/unpay`, { method: 'PUT' })
}

export function voidRecord(id: number): Promise<void> {
  return request<void>(`/fees/records/${id}`, { method: 'DELETE' })
}

/** 按球局报名人数生成 AA 分摊 */
export function splitGame(gameId: number, totalAmount: number, remark?: string): Promise<BillRun> {
  return request<BillRun>(`/fees/games/${gameId}/split`, {
    method: 'POST',
    body: { totalAmount, remark },
  })
}

export function fetchSummary(): Promise<FeeSummary> {
  return request<FeeSummary>('/fees/summary')
}

/** 金额展示：统一两位小数 */
export function money(value: number | null | undefined): string {
  return `¥${Number(value ?? 0).toFixed(2)}`
}
