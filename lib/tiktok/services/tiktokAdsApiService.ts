/**
 * TikTok Ads API v1.3 Service
 * Docs: https://business-api.tiktok.com/portal/docs
 *
 * Endpoints used:
 *   POST /open_api/v1.3/report/integrated/get/   – campaign & ad reports
 *   GET  /open_api/v1.3/campaign/get/             – campaign metadata
 *   GET  /open_api/v1.3/advertiser/info/          – validate token
 */

import { format, subDays, subMonths, eachMonthOfInterval, startOfMonth, endOfMonth, min, max } from 'date-fns'
import { calcROAS, calcCTR, calcCostPerOrder, calcConversionRate } from '../../utils/safeDivide'

const TIKTOK_API_BASE = 'https://business-api.tiktok.com/open_api/v1.3'
const PAGE_SIZE = 1000
const RATE_LIMIT_DELAY_MS = 300  // 300ms between requests to avoid 429

// ─── Types ────────────────────────────────────────────────────────────────────

export interface TikTokConnection {
  advertiserId: string
  accessToken: string
}

export interface TikTokApiError {
  code: number
  message: string
  request_id: string
}

export interface NormalizedCampaign {
  campaign_id: string
  campaign_name: string
  campaign_status: string
  campaign_objective: string
  date: string
  ad_spend: number
  gmv: number
  orders: number
  impressions: number
  clicks: number
  ctr: number
  roas: number
  cost_per_order: number
  conversion_rate: number
  currency: string
}

export interface NormalizedVideo {
  video_id: string
  video_name: string
  campaign_id: string
  date: string
  ad_spend: number
  gmv: number
  orders: number
  impressions: number
  clicks: number
  ctr: number
  roas: number
  view_rate_2s: number
  view_rate_6s: number
  view_rate_25: number
  view_rate_50: number
  view_rate_75: number
  view_rate_100: number
  currency: string
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/** Split a date range into monthly chunks (max 30 days each for API stability) */
function chunkDateRange(startDate: Date, endDate: Date): Array<{ from: string; to: string }> {
  const chunks: Array<{ from: string; to: string }> = []
  const months = eachMonthOfInterval({ start: startDate, end: endDate })

  for (const month of months) {
    const chunkStart = max([startOfMonth(month), startDate])
    const chunkEnd = min([endOfMonth(month), endDate])
    chunks.push({
      from: format(chunkStart, 'yyyy-MM-dd'),
      to: format(chunkEnd, 'yyyy-MM-dd'),
    })
  }

  return chunks
}

async function tiktokPost<T>(
  endpoint: string,
  accessToken: string,
  body: object
): Promise<{ data: T; code: number; message: string }> {
  const res = await fetch(`${TIKTOK_API_BASE}${endpoint}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Access-Token': accessToken,
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${res.statusText}`)
  }

  const json = await res.json()
  if (json.code !== 0) {
    throw new Error(`TikTok API Error ${json.code}: ${json.message} (request_id: ${json.request_id})`)
  }

  return json
}

async function tiktokGet<T>(
  endpoint: string,
  accessToken: string,
  params: Record<string, string>
): Promise<{ data: T; code: number; message: string }> {
  const qs = new URLSearchParams(params).toString()
  const res = await fetch(`${TIKTOK_API_BASE}${endpoint}?${qs}`, {
    headers: { 'Access-Token': accessToken },
  })

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${res.statusText}`)
  }

  const json = await res.json()
  if (json.code !== 0) {
    throw new Error(`TikTok API Error ${json.code}: ${json.message}`)
  }

  return json
}

// ─── Token Validation ─────────────────────────────────────────────────────────

export async function validateToken(conn: TikTokConnection): Promise<{
  valid: boolean
  advertiserName?: string
  error?: string
}> {
  try {
    const res = await tiktokGet<any>(
      '/advertiser/info/',
      conn.accessToken,
      {
        advertiser_ids: JSON.stringify([conn.advertiserId]),
        fields: JSON.stringify(['id', 'name', 'status', 'currency']),
      }
    )

    const advertiser = res.data?.list?.[0]
    if (!advertiser) {
      return { valid: false, error: 'ไม่พบ Advertiser ID กรุณาตรวจสอบข้อมูล' }
    }

    return { valid: true, advertiserName: advertiser.name }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error'

    if (msg.includes('40001') || msg.includes('token')) {
      return { valid: false, error: 'Access Token หมดอายุหรือไม่ถูกต้อง กรุณาสร้างใหม่' }
    }
    if (msg.includes('40002') || msg.includes('permission')) {
      return { valid: false, error: 'App ไม่มีสิทธิ์เข้าถึง Advertiser นี้' }
    }
    if (msg.includes('50002')) {
      return { valid: false, error: 'API Rate Limit เต็ม กรุณาลองใหม่ใน 1 นาที' }
    }

    return { valid: false, error: msg }
  }
}

// ─── Campaign Report ──────────────────────────────────────────────────────────

async function fetchCampaignReportChunk(
  conn: TikTokConnection,
  from: string,
  to: string
): Promise<NormalizedCampaign[]> {
  const results: NormalizedCampaign[] = []
  let page = 1

  while (true) {
    const res = await tiktokPost<any>('/report/integrated/get/', conn.accessToken, {
      advertiser_id: conn.advertiserId,
      report_type: 'BASIC',
      data_level: 'AUCTION_CAMPAIGN',
      dimensions: ['campaign_id', 'stat_time_day'],
      metrics: [
        'campaign_name',
        'objective_type',
        'campaign_status',
        'spend',
        'gross_profit',     // GMV from shopping objective
        'conversion',       // orders
        'impressions',
        'clicks',
        'ctr',
        'cost_per_result',  // cost per order
      ],
      start_date: from,
      end_date: to,
      page,
      page_size: PAGE_SIZE,
    })

    const rows = res.data?.list || []
    for (const row of rows) {
      const d = row.dimensions || {}
      const m = row.metrics || {}

      const adSpend = parseFloat(m.spend || '0')
      const gmv = parseFloat(m.gross_profit || '0')
      const orders = parseInt(m.conversion || '0', 10)
      const impressions = parseInt(m.impressions || '0', 10)
      const clicks = parseInt(m.clicks || '0', 10)

      results.push({
        campaign_id: d.campaign_id || 'unknown',
        campaign_name: m.campaign_name || 'Unknown Campaign',
        campaign_status: (m.campaign_status || 'UNKNOWN').toLowerCase(),
        campaign_objective: m.objective_type || 'UNKNOWN',
        date: d.stat_time_day?.substring(0, 10) || from,
        ad_spend: adSpend,
        gmv,
        orders,
        impressions,
        clicks,
        ctr: parseFloat(m.ctr || '0'),
        roas: calcROAS(gmv, adSpend),
        cost_per_order: calcCostPerOrder(adSpend, orders),
        conversion_rate: calcConversionRate(orders, clicks),
        currency: 'THB',
      })
    }

    const pageInfo = res.data?.page_info || {}
    if (page >= Math.ceil((pageInfo.total_number || 0) / PAGE_SIZE)) break
    page++
    await sleep(RATE_LIMIT_DELAY_MS)
  }

  return results
}

export async function fetchAllCampaignData(
  conn: TikTokConnection,
  months = 6
): Promise<NormalizedCampaign[]> {
  const endDate = new Date()
  const startDate = subMonths(endDate, months)
  const chunks = chunkDateRange(startDate, endDate)

  const all: NormalizedCampaign[] = []

  for (const chunk of chunks) {
    const data = await fetchCampaignReportChunk(conn, chunk.from, chunk.to)
    all.push(...data)
    await sleep(RATE_LIMIT_DELAY_MS)
  }

  return all
}

// ─── Ad (Video) Report ────────────────────────────────────────────────────────

async function fetchAdReportChunk(
  conn: TikTokConnection,
  from: string,
  to: string
): Promise<NormalizedVideo[]> {
  const results: NormalizedVideo[] = []
  let page = 1

  while (true) {
    const res = await tiktokPost<any>('/report/integrated/get/', conn.accessToken, {
      advertiser_id: conn.advertiserId,
      report_type: 'BASIC',
      data_level: 'AUCTION_AD',
      dimensions: ['ad_id', 'stat_time_day'],
      metrics: [
        'ad_name',
        'campaign_id',
        'spend',
        'gross_profit',
        'conversion',
        'impressions',
        'clicks',
        'ctr',
        // Video retention metrics (raw counts — we'll convert to %)
        'video_play_actions',        // 2s views
        'video_watched_6s',          // 6s views
        'video_views_p25',           // watched 25%
        'video_views_p50',           // watched 50%
        'video_views_p75',           // watched 75%
        'video_views_p100',          // completed views
      ],
      start_date: from,
      end_date: to,
      page,
      page_size: PAGE_SIZE,
    })

    const rows = res.data?.list || []

    for (const row of rows) {
      const d = row.dimensions || {}
      const m = row.metrics || {}

      const impressions = parseInt(m.impressions || '0', 10)
      const adSpend = parseFloat(m.spend || '0')
      const gmv = parseFloat(m.gross_profit || '0')
      const orders = parseInt(m.conversion || '0', 10)
      const clicks = parseInt(m.clicks || '0', 10)

      // TikTok returns raw counts — convert to % of impressions
      const toViewRate = (count: string | number) =>
        impressions > 0 ? parseFloat(((parseInt(String(count) || '0', 10) / impressions) * 100).toFixed(2)) : 0

      results.push({
        video_id: d.ad_id || 'unknown',
        video_name: m.ad_name || 'Unknown Ad',
        campaign_id: m.campaign_id || '',
        date: d.stat_time_day?.substring(0, 10) || from,
        ad_spend: adSpend,
        gmv,
        orders,
        impressions,
        clicks,
        ctr: parseFloat(m.ctr || '0'),
        roas: calcROAS(gmv, adSpend),
        view_rate_2s: toViewRate(m.video_play_actions),
        view_rate_6s: toViewRate(m.video_watched_6s),
        view_rate_25: toViewRate(m.video_views_p25),
        view_rate_50: toViewRate(m.video_views_p50),
        view_rate_75: toViewRate(m.video_views_p75),
        view_rate_100: toViewRate(m.video_views_p100),
        currency: 'THB',
      })
    }

    const pageInfo = res.data?.page_info || {}
    if (page >= Math.ceil((pageInfo.total_number || 0) / PAGE_SIZE)) break
    page++
    await sleep(RATE_LIMIT_DELAY_MS)
  }

  return results
}

export async function fetchAllAdData(
  conn: TikTokConnection,
  months = 6
): Promise<NormalizedVideo[]> {
  const endDate = new Date()
  const startDate = subMonths(endDate, months)
  const chunks = chunkDateRange(startDate, endDate)

  const all: NormalizedVideo[] = []

  for (const chunk of chunks) {
    const data = await fetchAdReportChunk(conn, chunk.from, chunk.to)
    all.push(...data)
    await sleep(RATE_LIMIT_DELAY_MS)
  }

  return all
}

// ─── Campaign Metadata ────────────────────────────────────────────────────────

export async function fetchCampaignMetadata(conn: TikTokConnection): Promise<
  Array<{ campaign_id: string; campaign_name: string; status: string; objective: string }>
> {
  const res = await tiktokGet<any>('/campaign/get/', conn.accessToken, {
    advertiser_id: conn.advertiserId,
    fields: JSON.stringify(['campaign_id', 'campaign_name', 'status', 'objective_type']),
    page_size: '100',
  })

  return (res.data?.list || []).map((c: any) => ({
    campaign_id: c.campaign_id,
    campaign_name: c.campaign_name,
    status: (c.status || 'UNKNOWN').toLowerCase(),
    objective: c.objective_type || 'UNKNOWN',
  }))
}
