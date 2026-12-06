/**
 * MCP 赛事线索 API
 *
 * badminton-scout MCP 每天把检索到的外部赛事推送到 POST /mcp/matches，
 * 这里只管读线索池（分页/筛选）和清掉垃圾线索，需 tournament:manage。
 */
import { request } from './http'

export interface McpMatch {
  id: number
  name: string
  /** 比赛开始日期，如 2026-12-20；抽取失败时为 null */
  startDate: string | null
  place: string | null
  /** 报名截止日期 */
  deadline: string | null
  /** 报名费文案，如「免费」「50元」 */
  fee: string | null
  organizer: string | null
  /** 原文链接（公众号临时链接会过期） */
  link: string | null
  /** 来源：wechat / web / mcp */
  source: string | null
  /** 0 待审核 1 已上架（只有已上架的才进赛事广场） */
  published: number
  /** ISO-8601，如 2026-12-06T10:00:00 */
  createTime: string
  updateTime: string
}

/** 日期维度筛选：比赛日期在今天及以后 / 已结束 / 没抽到日期 */
export type McpMatchStatus = 'all' | 'upcoming' | 'past' | 'undated'

/** 上架状态筛选（管理页）：全部 / 待审核 / 已上架 */
export type McpMatchShelf = 'all' | 'pending' | 'online'

export interface McpMatchPage {
  items: McpMatch[]
  total: number
  page: number
  pageSize: number
  pages: number
  hasMore: boolean
}

export function listMcpMatches(params: {
  page?: number
  pageSize?: number
  keyword?: string
  source?: string
  status?: McpMatchStatus
  published?: McpMatchShelf
} = {}): Promise<McpMatchPage> {
  const query = new URLSearchParams()
  query.set('page', String(params.page && params.page > 0 ? params.page : 1))
  query.set('pageSize', String(params.pageSize && params.pageSize > 0 ? params.pageSize : 20))
  if (params.keyword?.trim()) query.set('keyword', params.keyword.trim())
  if (params.source?.trim()) query.set('source', params.source.trim())
  if (params.status && params.status !== 'all') query.set('status', params.status)
  if (params.published && params.published !== 'all') query.set('published', params.published)
  return request<McpMatchPage>(`/mcp/matches?${query.toString()}`)
}

/** 公开：赛事广场，无需登录；只含已上架且未结束的赛事，按比赛日期从近到远 */
export function listPublicMcpMatches(params: {
  page?: number
  pageSize?: number
  keyword?: string
} = {}): Promise<McpMatchPage> {
  const query = new URLSearchParams()
  query.set('page', String(params.page && params.page > 0 ? params.page : 1))
  query.set('pageSize', String(params.pageSize && params.pageSize > 0 ? params.pageSize : 12))
  if (params.keyword?.trim()) query.set('keyword', params.keyword.trim())
  return request<McpMatchPage>(`/mcp/matches/public?${query.toString()}`)
}

/** 上架 / 下架（tournament:manage）：MCP 直推的线索默认待审核 */
export function setMcpMatchPublished(id: number, published: boolean): Promise<void> {
  return request<void>(`/mcp/matches/${id}/published?published=${published}`, { method: 'PUT' })
}

export function deleteMcpMatch(id: number): Promise<void> {
  return request<void>(`/mcp/matches/${id}`, { method: 'DELETE' })
}
