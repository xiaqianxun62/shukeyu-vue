import { request } from './http'

/** 事件时间线条目（数据库版，记录俱乐部事件：日期/标题/描述/标签/图片） */
export interface CultureTimelineItem {
  id: number
  /** YYYY-MM-DD */
  eventDate: string
  title: string
  description?: string | null
  tag?: string | null
  /** 图片 URL，换行分隔（/uploads/xxx） */
  photos?: string | null
  createdBy?: number | null
  createTime?: string
  updateTime?: string
}

export interface CultureTimelinePayload {
  eventDate: string
  title: string
  description?: string
  tag?: string
  photos?: string
}

/** 公开：时间线列表（按日期升序） */
export function listCultureTimeline(): Promise<CultureTimelineItem[]> {
  return request<CultureTimelineItem[]>('/culture-timeline')
}

export function getCultureTimelineItem(id: number): Promise<CultureTimelineItem> {
  return request<CultureTimelineItem>(`/culture-timeline/${id}`)
}

export function createCultureTimelineItem(payload: CultureTimelinePayload): Promise<CultureTimelineItem> {
  return request<CultureTimelineItem>('/culture-timeline', { method: 'POST', body: payload })
}

export function updateCultureTimelineItem(id: number, payload: CultureTimelinePayload): Promise<CultureTimelineItem> {
  return request<CultureTimelineItem>(`/culture-timeline/${id}`, { method: 'PUT', body: payload })
}

export function deleteCultureTimelineItem(id: number): Promise<void> {
  return request<void>(`/culture-timeline/${id}`, { method: 'DELETE' })
}
