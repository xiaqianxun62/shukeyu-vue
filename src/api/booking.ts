import { request } from './http'

/** 单个时段的状态：空闲 / 被占 / 自己订的 / 已过去 / 未开放预定 */
export type SlotStatus = 'FREE' | 'TAKEN' | 'MINE' | 'PAST' | 'CLOSED'

export interface CourtSlot {
  startTime: string
  endTime: string
  status: SlotStatus
  bookingId: number | null
  /** 预定人展示名：仅本人与管理员可见，别人订的为 null */
  owner: string | null
  remark: string | null
}

export interface CourtBoard {
  courtId: number
  courtName: string
  address: string | null
  openTime: string
  closeTime: string
  slotMinutes: number
  bookingEnabled: boolean
  /** 当前用户此刻能否在该场地预定（未开放、超出可提前天数都是 false） */
  bookable: boolean
  bookedCount: number
  slots: CourtSlot[]
}

export interface CourtDayBoard {
  date: string
  today: string
  bookingDates: string[]
  courts: CourtBoard[]
}

export interface CourtBookingItem {
  id: number
  courtId: number
  courtName: string | null
  userId: number
  userName: string | null
  bookingDate: string
  startTime: string
  endTime: string
  contact: string | null
  remark: string | null
  createTime: string | null
  mine: boolean
  cancellable: boolean
}

export interface BookPayload {
  courtId: number
  bookingDate: string
  startTime: string
  contact?: string
  remark?: string
}

/** 某天的时段盘面（不传日期取今天） */
export function fetchBoard(date?: string): Promise<CourtDayBoard> {
  return request<CourtDayBoard>(`/court-bookings/board${date ? `?date=${date}` : ''}`)
}

/** 预定一个时段 */
export function bookSlot(payload: BookPayload): Promise<CourtBookingItem> {
  return request<CourtBookingItem>('/court-bookings', { method: 'POST', body: payload })
}

/** 取消预定（本人或场地管理员） */
export function cancelBooking(id: number): Promise<void> {
  return request<void>(`/court-bookings/${id}`, { method: 'DELETE' })
}

/** 我的预定 */
export function myBookings(): Promise<CourtBookingItem[]> {
  return request<CourtBookingItem[]>('/court-bookings/mine')
}

/** 管理端：某天全部预定（需 court:manage） */
export function dayBookings(date?: string, courtId?: number): Promise<CourtBookingItem[]> {
  const params = new URLSearchParams()
  if (date) params.set('date', date)
  if (courtId) params.set('courtId', String(courtId))
  const qs = params.toString()
  return request<CourtBookingItem[]>(`/court-bookings/day${qs ? `?${qs}` : ''}`)
}

/** "2027-03-05" → "3月5日 周四" */
export function formatDateLabel(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const weekday = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(y, m - 1, d).getDay()]
  return `${m}月${d}日 ${weekday}`
}
