// Shopee Internal Seller Center API (cookie-based, no Partner ID needed)
// ใช้ session cookie จาก seller.shopee.co.th

const BASE = 'https://seller.shopee.co.th'

const HEADERS = (cookies: string) => ({
  Cookie: cookies,
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
  Referer: 'https://seller.shopee.co.th/portal/dashboard',
  Accept: 'application/json',
  'Content-Type': 'application/json',
  'X-Requested-With': 'XMLHttpRequest',
})

function decodeCookie(b64: string): string {
  return Buffer.from(b64, 'base64').toString('utf8')
}

export type CookieConn = { accessTokenEncrypted: string | null; shopId: string | null }

async function call(conn: CookieConn, path: string, params: Record<string, any> = {}): Promise<any> {
  const cookies = decodeCookie(conn.accessTokenEncrypted ?? '')
  const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))
  const url = `${BASE}${path}?${qs}`
  const res = await fetch(url, { headers: HEADERS(cookies) as any })
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${path}`)
  const json = await res.json()
  if (json?.code !== 0 && json?.error) throw new Error(`Shopee error ${json.error}: ${json.msg ?? json.message ?? ''}`)
  return json
}

// ─── Shop ────────────────────────────────────────────────────────────────────

export async function getShopInfoInternal(conn: CookieConn) {
  const cookies = decodeCookie(conn.accessTokenEncrypted ?? '')
  const res = await fetch(`${BASE}/api/v2/account/shop_info/`, { headers: HEADERS(cookies) as any })
  const json = await res.json()
  return json?.data ?? json
}

// ─── Orders ──────────────────────────────────────────────────────────────────

export async function getOrderListInternal(conn: CookieConn, timeFrom: number, timeTo: number) {
  const orders: any[] = []
  let pageNumber = 1
  let hasMore = true

  while (hasMore) {
    const json = await call(conn, '/api/v2/orders/get_order_detail_list/', {
      create_time_from: timeFrom,
      create_time_to: timeTo,
      page_size: 100,
      page_number: pageNumber,
    }).catch(() => null)

    if (!json) break
    const list = json?.data?.list ?? json?.list ?? []
    if (list.length === 0) break

    orders.push(...list)
    hasMore = list.length === 100
    pageNumber++
  }

  return orders
}

// ─── Products ─────────────────────────────────────────────────────────────────

export async function getItemListInternal(conn: CookieConn) {
  const items: any[] = []
  let pageNumber = 1
  let hasMore = true

  while (hasMore) {
    const json = await call(conn, '/api/v2/products/get_all_items/', {
      page_size: 100,
      page_number: pageNumber,
      status: 'NORMAL',
    }).catch(() => null)

    if (!json) break
    const list = json?.data?.list ?? json?.list ?? []
    if (list.length === 0) break

    items.push(...list)
    hasMore = list.length === 100
    pageNumber++
  }

  return items
}

// ─── Ads / PAS ───────────────────────────────────────────────────────────────

export async function getCampaignListInternal(conn: CookieConn) {
  const json = await call(conn, '/api/pas/v1/ads/get_campaign_list/', {
    page_size: 100,
    page_number: 1,
  }).catch(() => null)
  return json?.data?.campaign_list ?? json?.list ?? []
}

export async function getAdsDailyPerfInternal(conn: CookieConn, dateFrom: string, dateTo: string) {
  const json = await call(conn, '/api/pas/v1/report/get_daily_report/', {
    start_date: dateFrom,
    end_date: dateTo,
  }).catch(() => null)
  return json?.data?.report_list ?? json?.list ?? []
}

export async function getWalletBalance(conn: CookieConn): Promise<number> {
  const cookies = decodeCookie(conn.accessTokenEncrypted ?? '')
  const res = await fetch(`${BASE}/api/pas/v1/wallet/get/`, {
    headers: {
      Cookie: cookies,
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
      Referer: 'https://seller.shopee.co.th/portal/marketing/pas/index',
      Accept: 'application/json',
    },
  })
  const json = await res.json()
  if (json?.code !== 0) throw new Error(`Wallet API error: ${json?.msg}`)
  return (json?.data?.ads_credit?.total ?? 0) / 100_000
}

export const shopeeInternal = {
  getShopInfo: getShopInfoInternal,
  getOrderList: getOrderListInternal,
  getItemList: getItemListInternal,
  getCampaignList: getCampaignListInternal,
  getAdsDailyPerf: getAdsDailyPerfInternal,
  getWalletBalance,
}
