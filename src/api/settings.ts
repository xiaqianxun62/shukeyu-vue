import { request, uploadFile } from './http'

/** 站点可配置文案（后端 Redis 存，零数据库依赖，GET 公开、PUT 需登录） */

export interface HomePoem {
  line1: string
  line2: string
  source: string
}

export function getHomePoem(): Promise<HomePoem> {
  return request<HomePoem>('/settings/home-poem')
}

/**
 * 修改首页诗句文案。前端只传需要改的字段（后端做 merge，空字段跳过）。
 * PUT /settings/home-poem 需要登录。
 */
export function updateHomePoem(patch: Partial<HomePoem>): Promise<HomePoem> {
  return request<HomePoem>('/settings/home-poem', {
    method: 'PUT',
    body: patch,
  })
}

/** 首页弹窗公告（enabled="1" 时展示；version 内容更新时后端自增，前端据此重新弹） */
export interface HomeNotice {
  enabled: string
  title: string
  content: string
  version: string
  /** 展示频率：always=每次进入 / daily=每天一次 / once=同一内容只弹一次 */
  frequency: string
  /** 弹窗背景色 */
  bgColor: string
  /** 标题色 */
  titleColor: string
  /** 正文色 */
  contentColor: string
  /** 按钮背景色 */
  btnBgColor: string
  /** 按钮文字色 */
  btnTextColor: string
  /** 宽度 px */
  width: string
  /** 高度 px，"0" = 高度自适应 */
  height: string
  /** 标题字号 px */
  titleSize: string
  /** 正文字号 px */
  contentSize: string
  /** 按钮字号 px */
  btnSize: string
  /** 媒体类型：""=无 / image / video */
  mediaType: string
  /** 媒体地址（/uploads/xxx） */
  mediaUrl: string
}

export function getHomeNotice(): Promise<HomeNotice> {
  return request<HomeNotice>('/settings/home-notice')
}

/** 修改首页弹窗公告。前端只传需要改的字段（后端做 merge，空字段跳过）。仅管理员。 */
export function updateHomeNotice(patch: Partial<HomeNotice>): Promise<HomeNotice> {
  return request<HomeNotice>('/settings/home-notice', {
    method: 'PUT',
    body: patch,
  })
}

/** 上传公告媒体（图片/视频），返回 mediaType + mediaUrl。仅管理员。 */
export function uploadNoticeMedia(file: File): Promise<{ mediaType: string; mediaUrl: string }> {
  return uploadFile('/settings/upload-notice-media', file)
}

/** 上传装备 3D 模型（glb/gltf），返回 /uploads/xxx URL。仅管理员。 */
export function uploadGearModel(file: File): Promise<{ mediaType: string; mediaUrl: string }> {
  return uploadFile('/settings/upload-gear-model', file)
}

/** 全站页脚文案（小程序 & PC 官网底部共用） */
export interface FooterConfig {
  text: string
}

export function getFooter(): Promise<FooterConfig> {
  return request<FooterConfig>('/settings/footer')
}

/** 修改页脚文案。仅管理员。 */
export function updateFooter(patch: Partial<FooterConfig>): Promise<FooterConfig> {
  return request<FooterConfig>('/settings/footer', {
    method: 'PUT',
    body: patch,
  })
}

/** 俱乐部文化（官网首页展示区块，管理页编辑；enabled=0 时官网不展示） */
export interface ClubCulture {
  /** "1" 展示 / "0" 隐藏 */
  enabled: string
  /** 俱乐部名称 */
  title: string
  /** 一句话口号 */
  slogan: string
  /** 介绍正文（多段，按换行分段展示） */
  intro: string
  /** 核心价值观（每行一条） */
  values: string
  /** 照片列表（换行分隔的 /uploads URL） */
  photos: string
}

/** 读取文化配置：数据库版（落库），后端首次读取会把旧 Redis 数据迁移过来 */
export function getClubCulture(): Promise<ClubCulture> {
  return request<ClubCulture>('/culture-info')
}

/**
 * 修改文化配置。仅管理员，数据落库。
 * enabled 需显式传值（含 "0"）；photos 传空串可清空；其余字段空串跳过不修改。
 */
export function updateClubCulture(patch: Partial<ClubCulture>): Promise<ClubCulture> {
  return request<ClubCulture>('/culture-info', {
    method: 'PUT',
    body: patch,
  })
}

/**
 * 俱乐部文化时间线条目：管理页自定义编辑后，官网首页按时间轴展示。
 * date 用 YYYY-MM-DD（或 YYYY-MM），tag 为可选标签（如 里程碑 / 赛事 / 日常）。
 */
export interface CultureTimelineItem {
  id: number
  date: string
  title: string
  description: string
  tag?: string
}

/** 读取时间线（后端 items 为 JSON 数组字符串，解析失败时降级为空数组） */
export async function getCultureTimelineItems(): Promise<CultureTimelineItem[]> {
  try {
    const res = await request<{ items: string }>('/settings/culture-timeline')
    const parsed: unknown = JSON.parse(res.items || '[]')
    return Array.isArray(parsed) ? (parsed as CultureTimelineItem[]) : []
  } catch {
    return []
  }
}

/** 整体覆盖写入时间线（后端校验必须为 JSON 数组） */
export function updateCultureTimelineItems(items: CultureTimelineItem[]): Promise<void> {
  return request<void>('/settings/culture-timeline', {
    method: 'PUT',
    body: { items: JSON.stringify(items) },
  })
}
