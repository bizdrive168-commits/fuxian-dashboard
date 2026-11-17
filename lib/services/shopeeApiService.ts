import crypto from 'crypto'

const BASE_URL = 'https://partner.shopeemobile.com'

export type ApiConnection = {
  partnerId: string | null
  partnerKeyEncrypted: string | null
  accessTokenEncrypted: string | null
  shopId: string | null
}

function decode(b64: string | null): string {
  if (!b64) return ''
  return Buffer.from(b64, 'base64').toString('utf8')
}

function signPublic(partnerKey: string, partnerId: number, apiPath: string, timestamp: number): string {
  const base = `${partnerId}${apiPath}${timestamp}`
  return crypto.createHmac('sha256', partnerKey).update(base).digest('hex')
}

function signShop(partnerKey: string, partnerId: number, apiPath: string, timestamp: number, accessToken: string, shopId: number): string {
  const base = `${partnerId}${apiPath}${timestamp}${accessToken}${shopId}`
  return crypto.createHmac('sha256', partnerKey).update(base).digest('hex')
}

async function callApi(conn: ApiConnection, apiPath: string, params: Record<string, string | number> = {}): Promise<any> {
  const partnerId = parseInt(conn.partnerId ?? '')
  const partnerKey = decode(conn.partnerKeyEncrypted)
  const shopId = parseInt(conn.shopId ?? '')
  const accessToken = decode(conn.accessTokenEncrypted)
  const timestamp = Math.floor(Date.now() / 1000)

  if (!partnerId || !partnerKey || !shopId || !accessToken) {
    throw new Error('Shopee credentials ไม่ครบ — กรอก Partner ID, Partner Key, Shop ID, Access Token ใน API Connection')
  }

  const sign = signShop(partnerKey, partnerId, apiPath, timestamp, accessToken, shopId)
  const qs = new URLSearchParams({
    partner_id: String(partnerId),
    timestamp: String(timestamp),
    access_token: accessToken,
    shop_id: String(shopId),
    sign,
    ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])),
  })

  const url = `${BASE_URL}${apiPath}?${qs}`
  const res = await fetch(url, { headers: { 'Content-Type': 'application/json' } })
  const json = await res.json()
  if (json.error && json.error !== '') throw new Error(`Shopee API error ${json.error}: ${json.message}`)
  return json
}

// ─── OAuth ──────────────────────────────────────────────

export function buildOAuthUrl(partnerId: number, partnerKey: string, redirectUrl: string): string {
  const apiPath = '/api/v2/shop/auth_partner'
  const timestamp = Math.floor(Date.now() / 1000)
  const sign = signPublic(partnerKey, partnerId, apiPath, timestamp)
  const qs = new URLSearchParams({
    partner_id: String(partnerId),
    timestamp: String(timestamp),
    sign,
    redirect: redirectUrl,
  })
  return `${BASE_URL}${apiPath}?${qs}`
}

export async function exchangeToken(partnerId: number, partnerKey: string, code: string, shopId: number): Promise<{ access_token: string; refresh_token: string; expire_in: number }> {
  const apiPath = '/api/v2/auth/token/get'
  const timestamp = Math.floor(Date.now() / 1000)
  const sign = signPublic(partnerKey, partnerId, apiPath, timestamp)

  const res = await fetch(`${BASE_URL}${apiPath}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, shop_id: shopId, partner_id: partnerId }),
    // sign in query
  })
  const qs = new URLSearchParams({ partner_id: String(partnerId), timestamp: String(timestamp), sign })
  const res2 = await fetch(`${BASE_URL}${apiPath}?${qs}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, shop_id: shopId, partner_id: partnerId }),
  })
  const json = await res2.json()
  if (json.error) throw new Error(`Token exchange error: ${json.message}`)
  return json
}

export async function refreshAccessToken(conn: ApiConnection): Promise<{ access_token: string; refresh_token: string; expire_in: number }> {
  const partnerId = parseInt(conn.partnerId ?? '')
  const partnerKey = decode(conn.partnerKeyEncrypted)
  const shopId = parseInt(conn.shopId ?? '')
  const refreshToken = decode(conn.accessTokenEncrypted) // stored as accessTokenEncrypted for simplicity — real impl should store separately

  const apiPath = '/api/v2/auth/access_token/get'
  const timestamp = Math.floor(Date.now() / 1000)
  const sign = signPublic(partnerKey, partnerId, apiPath, timestamp)
  const qs = new URLSearchParams({ partner_id: String(partnerId), timestamp: String(timestamp), sign })

  const res = await fetch(`${BASE_URL}${apiPath}?${qs}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: refreshToken, shop_id: shopId, partner_id: partnerId }),
  })
  const json = await res.json()
  if (json.error) throw new Error(`Token refresh error: ${json.message}`)
  return json
}

// ─── Shop ────────────────────────────────────────────────

export async function getShopInfo(conn: ApiConnection): Promise<{ shop_name: string; status: string; [k: string]: any }> {
  const json = await callApi(conn, '/api/v2/shop/get_shop_info')
  return json.response
}

// ─── Orders ─────────────────────────────────────────────

export type ShopeeOrder = {
  order_sn: string
  order_status: string
  create_time: number
  update_time: number
  total_amount: number
  currency: string
  buyer_user_id: number
  buyer_username: string
  recipient_address: { region: string; state: string; city: string }
  items_list?: ShopeeOrderItem[]
}

export type ShopeeOrderItem = {
  item_id: number
  item_name: string
  model_id: number
  model_name: string
  model_sku: string
  order_price: number
  original_price: number
  model_quantity_purchased: number
}

export async function getOrderList(conn: ApiConnection, timeFrom: number, timeTo: number): Promise<ShopeeOrder[]> {
  const orders: ShopeeOrder[] = []
  let cursor = ''
  let hasMore = true

  while (hasMore) {
    const params: Record<string, string | number> = {
      time_range_field: 'create_time',
      time_from: timeFrom,
      time_to: timeTo,
      page_size: 100,
      order_status: 'ALL',
    }
    if (cursor) params.cursor = cursor

    const json = await callApi(conn, '/api/v2/order/get_order_list', params)
    const { order_list = [], next_cursor, more } = json.response ?? {}

    if (order_list.length > 0) {
      const snList: string[] = order_list.map((o: any) => o.order_sn)
      const details = await getOrderDetail(conn, snList)
      orders.push(...details)
    }

    cursor = next_cursor ?? ''
    hasMore = !!more
  }

  return orders
}

export async function getOrderDetail(conn: ApiConnection, orderSnList: string[]): Promise<ShopeeOrder[]> {
  const allOrders: ShopeeOrder[] = []
  for (let i = 0; i < orderSnList.length; i += 50) {
    const batch = orderSnList.slice(i, i + 50)
    const json = await callApi(conn, '/api/v2/order/get_order_detail', {
      order_sn_list: batch.join(','),
      response_optional_fields: 'buyer_user_id,buyer_username,estimated_shipping_fee,recipient_address,actual_shipping_cost,total_amount,currency,items_list',
    })
    allOrders.push(...(json.response?.order_list ?? []))
  }
  return allOrders
}

// ─── Products ────────────────────────────────────────────

export type ShopeeItem = {
  item_id: number
  item_name: string
  item_status: string
  category_id: number
  create_time: number
  update_time: number
  price_info: { original_price: number; current_price: number; currency: string }[]
  stock_info: { current_stock: number }[]
  image: { image_url_list: string[] }
  sales: number
  view_count: number
}

export async function getItemList(conn: ApiConnection): Promise<ShopeeItem[]> {
  const items: ShopeeItem[] = []
  let offset = 0
  let hasMore = true

  while (hasMore) {
    const json = await callApi(conn, '/api/v2/product/get_item_list', {
      offset,
      page_size: 100,
      item_status: 'NORMAL',
    })
    const { item = [], total_count, next_offset_value } = json.response ?? {}

    if (item.length === 0) break

    const itemIds: number[] = item.map((i: any) => i.item_id)
    const details = await getItemBaseInfo(conn, itemIds)
    items.push(...details)

    offset = next_offset_value ?? offset + 100
    hasMore = items.length < (total_count ?? 0)
  }

  return items
}

export async function getItemBaseInfo(conn: ApiConnection, itemIds: number[]): Promise<ShopeeItem[]> {
  const allItems: ShopeeItem[] = []
  for (let i = 0; i < itemIds.length; i += 50) {
    const batch = itemIds.slice(i, i + 50)
    const json = await callApi(conn, '/api/v2/product/get_item_base_info', {
      item_id_list: batch.join(','),
      need_tax_info: '0',
      need_complaint_policy: '0',
    })
    allItems.push(...(json.response?.item_list ?? []))
  }
  return allItems
}

// ─── Ads (Marketing Partner API) ────────────────────────

export type ShopeeCampaign = {
  campaignid: number
  campaignname: string
  campaigntype: string
  state: string
  budget: number
  daily_budget: number
}

export type ShopeeAdsDailyPerf = {
  date: string
  impression: number
  click: number
  expense: number
  gmv: number
  order: number
  ctr: number
  roas: number
  cpc: number
  cr: number
}

export async function getCampaignList(conn: ApiConnection): Promise<ShopeeCampaign[]> {
  const json = await callApi(conn, '/api/v2/ads/get_campaign_list', { page_size: 100, page_number: 1 })
  return json.response?.campaign_info_list ?? []
}

export async function getAdsDailyPerformance(conn: ApiConnection, dateFrom: string, dateTo: string): Promise<ShopeeAdsDailyPerf[]> {
  const json = await callApi(conn, '/api/v2/ads/get_daily_performance', {
    start_date: dateFrom,
    end_date: dateTo,
    ad_type: 'ALL',
  })
  return json.response?.report_list ?? []
}

// ─── Singleton export ─────────────────────────────────────

export const shopeeApi = {
  getShopInfo,
  getOrderList,
  getItemList,
  getCampaignList,
  getAdsDailyPerformance,
  buildOAuthUrl,
  exchangeToken,
  refreshAccessToken,
}
