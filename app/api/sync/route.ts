import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db/prisma'
import { shopeeApi } from '@/lib/services/shopeeApiService'
import { shopeeInternal } from '@/lib/services/shopeeInternalApiService'
import {
  generateMockOrders, generateMockProducts, generateMockCampaigns,
  generateMockKeywords, generateMockDailyMetrics, generateMockOrderItems,
} from '@/lib/services/mockShopeeApiService'

const DEFAULT_USER_ID = 1

export async function GET() {
  const logs = await prisma.syncLog.findMany({ orderBy: { createdAt: 'desc' }, take: 50 })
  return Response.json({ logs })
}

export async function POST(req: NextRequest) {
  const body = await req.json()
  const dataTypes: string[] = body.dataTypes ?? ['orders', 'products', 'campaigns', 'daily_metrics']
  const startedAt = new Date()
  const results: Record<string, { total: number; success: number; error?: string }> = {}

  const conn = await prisma.apiConnection.findFirst({ where: { userId: DEFAULT_USER_ID } })
  const platform = conn?.platform ?? 'mock'

  try {
    if (platform === 'mock') {
      await syncMock(dataTypes, results)
    } else if (platform === 'shopee_cookie') {
      if (!conn) throw new Error('ไม่พบ connection')
      await syncCookie(conn, dataTypes, results)
    } else {
      if (!conn) throw new Error('ไม่พบ connection')
      await syncShopeeOpenApi(conn, dataTypes, results)
    }

    const finishedAt = new Date()
    for (const [dataType, res] of Object.entries(results)) {
      await prisma.syncLog.create({
        data: {
          platform,
          syncType: body.syncType ?? 'manual',
          dataType,
          syncStatus: res.error ? 'failed' : 'success',
          totalRecords: res.total,
          successRecords: res.success,
          failedRecords: res.error ? 1 : 0,
          errorMessage: res.error ?? null,
          startedAt,
          finishedAt,
          durationSeconds: (finishedAt.getTime() - startedAt.getTime()) / 1000,
          triggeredBy: 'user',
        },
      })
    }

    if (conn) await prisma.apiConnection.update({ where: { id: conn.id }, data: { lastSyncAt: new Date() } })
    return Response.json({ success: true, results, totalRecords: Object.values(results).reduce((s, r) => s + r.total, 0) })
  } catch (e: any) {
    const finishedAt = new Date()
    await prisma.syncLog.create({
      data: { platform, syncType: 'manual', dataType: 'all', syncStatus: 'failed', totalRecords: 0, successRecords: 0, failedRecords: 1, errorMessage: e.message, startedAt, finishedAt, durationSeconds: (finishedAt.getTime() - startedAt.getTime()) / 1000, triggeredBy: 'user' },
    })
    return Response.json({ error: e.message }, { status: 500 })
  }
}

// ─── Mock ─────────────────────────────────────────────────────────────────────

async function syncMock(dataTypes: string[], results: Record<string, any>) {
  if (dataTypes.includes('daily_metrics')) {
    const data = generateMockDailyMetrics(30); await prisma.dailyMetric.deleteMany(); await prisma.dailyMetric.createMany({ data })
    results.daily_metrics = { total: data.length, success: data.length }
  }
  if (dataTypes.includes('products')) {
    const data = generateMockProducts(50); await prisma.product.deleteMany(); await prisma.product.createMany({ data })
    results.products = { total: data.length, success: data.length }
  }
  if (dataTypes.includes('campaigns')) {
    const data = generateMockCampaigns(20); await prisma.adsCampaign.deleteMany(); await prisma.adsCampaign.createMany({ data })
    results.campaigns = { total: data.length, success: data.length }
  }
  if (dataTypes.includes('keywords')) {
    const data = generateMockKeywords(100); await prisma.adsKeyword.deleteMany(); await prisma.adsKeyword.createMany({ data })
    results.keywords = { total: data.length, success: data.length }
  }
  if (dataTypes.includes('orders')) {
    await prisma.orderItem.deleteMany(); await prisma.order.deleteMany()
    const data = generateMockOrders(300)
    for (const order of data) {
      const created = await prisma.order.create({ data: order })
      await prisma.orderItem.createMany({ data: generateMockOrderItems(created.id, 3) })
    }
    results.orders = { total: 300, success: 300 }
  }
}

// ─── Cookie (Seller Center internal API) ─────────────────────────────────────

async function syncCookie(conn: any, dataTypes: string[], results: Record<string, any>) {
  const now = Math.floor(Date.now() / 1000)
  const thirtyDaysAgo = now - 30 * 86400

  if (dataTypes.includes('orders')) {
    try {
      const orders = await shopeeInternal.getOrderList(conn, thirtyDaysAgo, now)
      await prisma.orderItem.deleteMany(); await prisma.order.deleteMany()
      for (const o of orders) {
        const created = await prisma.order.create({
          data: {
            orderId: o.order_sn ?? String(o.ordersn ?? o.id),
            orderStatus: o.order_status ?? o.status ?? 'PAID',
            createTime: new Date((o.create_time ?? now) * 1000),
            totalAmount: o.total_amount ?? o.gmv ?? 0,
            buyerUsername: o.buyer_username ?? o.buyer?.username ?? '',
            buyerRegion: o.recipient_address?.state ?? o.region ?? '',
          },
        })
        const items = o.items ?? o.item_list ?? []
        if (items.length > 0) {
          await prisma.orderItem.createMany({
            data: items.map((it: any) => ({
              orderId: created.id,
              itemId: String(it.item_id ?? it.itemid ?? ''),
              itemName: it.item_name ?? it.name ?? '',
              modelId: String(it.model_id ?? ''),
              modelName: it.model_name ?? '',
              sku: it.model_sku ?? it.sku ?? '',
              quantity: it.model_quantity_purchased ?? it.quantity ?? 1,
              price: it.order_price ?? it.price ?? 0,
              originalPrice: it.original_price ?? it.price ?? 0,
            })),
          })
        }
      }
      results.orders = { total: orders.length, success: orders.length }
      if (dataTypes.includes('daily_metrics')) {
        await buildDailyMetricsFromOrders()
        results.daily_metrics = { total: 30, success: 30 }
      }
    } catch (e: any) { results.orders = { total: 0, success: 0, error: e.message } }
  }

  if (dataTypes.includes('products')) {
    try {
      const items = await shopeeInternal.getItemList(conn)
      await prisma.product.deleteMany()
      await prisma.product.createMany({
        data: items.map((item: any) => ({
          itemId: String(item.item_id ?? item.itemid ?? ''),
          itemName: item.item_name ?? item.name ?? '',
          status: item.item_status ?? item.status ?? 'active',
          categoryId: String(item.category_id ?? ''),
          price: item.price ?? item.price_info?.[0]?.current_price ?? 0,
          stock: item.stock ?? item.stock_info?.[0]?.current_stock ?? 0,
          itemImage: item.image?.image_url_list?.[0] ?? item.image_url ?? null,
          unitsSold: item.sold ?? item.sales ?? 0,
          gmv: (item.price ?? 0) * (item.sold ?? item.sales ?? 0),
        })),
      })
      results.products = { total: items.length, success: items.length }
    } catch (e: any) { results.products = { total: 0, success: 0, error: e.message } }
  }

  if (dataTypes.includes('campaigns')) {
    try {
      const campaigns = await shopeeInternal.getCampaignList(conn)
      await prisma.adsCampaign.deleteMany()
      if (campaigns.length > 0) {
        await prisma.adsCampaign.createMany({
          data: campaigns.map((c: any) => ({
            campaignId: String(c.campaignid ?? c.campaign_id ?? c.id ?? ''),
            campaignName: c.campaignname ?? c.campaign_name ?? c.name ?? '',
            campaignType: c.campaigntype ?? c.campaign_type ?? 'PRODUCT_ADS',
            campaignStatus: c.state ?? c.status ?? 'active',
            budget: c.budget ?? 0,
            adSpend: c.cost ?? c.expense ?? 0,
            gmv: c.gmv ?? 0,
            orders: c.order ?? c.orders ?? 0,
            impressions: c.impression ?? c.impressions ?? 0,
            clicks: c.click ?? c.clicks ?? 0,
            roas: c.roas ?? 0,
            ctr: c.ctr ?? 0,
            cpc: c.cpc ?? 0,
          })),
        })
      }
      results.campaigns = { total: campaigns.length, success: campaigns.length }
    } catch (e: any) { results.campaigns = { total: 0, success: 0, error: e.message } }
  }
}

// ─── Shopee Open Platform API ─────────────────────────────────────────────────

async function syncShopeeOpenApi(conn: any, dataTypes: string[], results: Record<string, any>) {
  const now = Math.floor(Date.now() / 1000)
  const thirtyDaysAgo = now - 30 * 86400

  if (dataTypes.includes('orders')) {
    try {
      const orders = await shopeeApi.getOrderList(conn, thirtyDaysAgo, now)
      await prisma.orderItem.deleteMany(); await prisma.order.deleteMany()
      for (const o of orders) {
        const created = await prisma.order.create({
          data: {
            orderId: o.order_sn,
            orderStatus: o.order_status,
            createTime: new Date(o.create_time * 1000),
            totalAmount: o.total_amount ?? 0,
            buyerUsername: o.buyer_username ?? '',
            buyerRegion: o.recipient_address?.region ?? o.recipient_address?.state ?? '',
          },
        })
        if (o.items_list) {
          await prisma.orderItem.createMany({
            data: (o.items_list as any[]).map((it: any) => ({
              orderId: created.id, itemId: String(it.item_id), itemName: it.item_name ?? '',
              modelId: String(it.model_id ?? ''), modelName: it.model_name ?? '', sku: it.model_sku ?? '',
              quantity: it.model_quantity_purchased ?? 1, price: it.order_price ?? 0, originalPrice: it.original_price ?? 0,
            })),
          })
        }
      }
      results.orders = { total: orders.length, success: orders.length }
      if (dataTypes.includes('daily_metrics')) { await buildDailyMetricsFromOrders(); results.daily_metrics = { total: 30, success: 30 } }
    } catch (e: any) { results.orders = { total: 0, success: 0, error: e.message } }
  }

  if (dataTypes.includes('products')) {
    try {
      const items = await shopeeApi.getItemList(conn)
      await prisma.product.deleteMany()
      await prisma.product.createMany({
        data: items.map(item => ({
          itemId: String(item.item_id), itemName: item.item_name, status: item.item_status ?? 'active',
          categoryId: String(item.category_id ?? ''), price: item.price_info?.[0]?.current_price ?? 0,
          stock: item.stock_info?.[0]?.current_stock ?? 0, itemImage: item.image?.image_url_list?.[0] ?? null,
          unitsSold: item.sales ?? 0, gmv: (item.price_info?.[0]?.current_price ?? 0) * (item.sales ?? 0),
        })),
      })
      results.products = { total: items.length, success: items.length }
    } catch (e: any) { results.products = { total: 0, success: 0, error: e.message } }
  }
}

// ─── Helper ───────────────────────────────────────────────────────────────────

async function buildDailyMetricsFromOrders() {
  const orders = await prisma.order.findMany({ where: { orderStatus: { not: 'CANCELLED' } }, orderBy: { createTime: 'asc' } })
  const cancelled = await prisma.order.findMany({ where: { orderStatus: 'CANCELLED' } })
  const byDate: Record<string, { gmv: number; orders: number; cancelled: number }> = {}
  for (const o of orders) {
    const key = o.createTime.toISOString().slice(0, 10)
    if (!byDate[key]) byDate[key] = { gmv: 0, orders: 0, cancelled: 0 }
    byDate[key].gmv += o.totalAmount; byDate[key].orders += 1
  }
  for (const o of cancelled) {
    const key = o.createTime.toISOString().slice(0, 10)
    if (!byDate[key]) byDate[key] = { gmv: 0, orders: 0, cancelled: 0 }
    byDate[key].cancelled += 1
  }
  await prisma.dailyMetric.deleteMany()
  for (const [dateStr, d] of Object.entries(byDate)) {
    await prisma.dailyMetric.create({
      data: {
        date: new Date(dateStr), gmv: d.gmv, netSales: d.gmv, orders: d.orders + d.cancelled,
        paidOrders: d.orders, cancelledOrders: d.cancelled, returnedOrders: 0, unitsSold: d.orders,
        adSpend: 0, impressions: 0, clicks: 0, ctr: 0, roas: 0, averageOrderValue: d.orders > 0 ? d.gmv / d.orders : 0,
      },
    })
  }
}
