import { getDb } from '@/lib/tiktok/db'
import { gosellOrders, gosellCustomers } from '@/lib/tiktok/db/schema'
import { sql, eq, and, gte, lte } from 'drizzle-orm'

export type DateRange = { from: string; to: string } | null

export async function getChannelList(): Promise<string[]> {
  const db = getDb()
  const rows = await db
    .selectDistinct({ channel: gosellOrders.channel })
    .from(gosellOrders)
    .orderBy(gosellOrders.channel)
  return rows.map(r => r.channel).filter(Boolean)
}

export async function hasData(): Promise<boolean> {
  const db = getDb()
  const rows = await db.select({ id: gosellOrders.id }).from(gosellOrders).limit(1)
  return rows.length > 0
}

// Build drizzle where clause for date + optional channel
function buildWhere(channel?: string, dr?: DateRange | null) {
  const parts = []
  if (channel) parts.push(eq(gosellOrders.channel, channel))
  if (dr) {
    parts.push(gte(gosellOrders.orderDate, dr.from))
    parts.push(lte(gosellOrders.orderDate, dr.to))
  }
  return parts.length === 0 ? undefined : parts.length === 1 ? parts[0] : and(...parts as [ReturnType<typeof eq>, ...ReturnType<typeof eq>[]])
}

async function fetchOrderRows(channel?: string, dr?: DateRange | null) {
  const db = getDb()
  const where = buildWhere(channel, dr)
  return where
    ? db.select().from(gosellOrders).where(where)
    : db.select().from(gosellOrders)
}

export interface ChannelKPIs {
  totalGMV: number
  totalOrders: number
  totalCustomers: number
  aov: number
  cancelRate: number
  channels: { channel: string; gmv: number; orders: number }[]
}

export async function getOverviewKPIs(dr?: DateRange | null): Promise<ChannelKPIs> {
  const rows = await fetchOrderRows(undefined, dr)

  const orderMap = new Map<string, { channel: string; amount: number; cancelled: boolean }>()
  for (const r of rows) {
    if (!orderMap.has(r.orderId)) {
      orderMap.set(r.orderId, {
        channel: r.channel,
        amount: r.totalAmount ?? 0,
        cancelled: (r.orderStatus ?? '').includes('ยกเลิก'),
      })
    }
  }

  const allOrders = [...orderMap.values()]
  const activeOrders = allOrders.filter(o => !o.cancelled)
  const totalGMV = activeOrders.reduce((s, o) => s + o.amount, 0)
  const totalOrders = activeOrders.length
  const cancelRate = allOrders.length > 0 ? (allOrders.length - activeOrders.length) / allOrders.length : 0

  const channelMap = new Map<string, { gmv: number; orders: number }>()
  for (const o of activeOrders) {
    const c = channelMap.get(o.channel) ?? { gmv: 0, orders: 0 }
    c.gmv += o.amount; c.orders++
    channelMap.set(o.channel, c)
  }
  const channels = [...channelMap.entries()]
    .map(([channel, v]) => ({ channel, ...v }))
    .sort((a, b) => b.gmv - a.gmv)

  const db = getDb()
  const custRows = await db.select({ count: sql<number>`count(*)` }).from(gosellCustomers)
  const totalCustomers = custRows[0]?.count ?? 0

  return {
    totalGMV,
    totalOrders,
    totalCustomers,
    aov: totalOrders > 0 ? totalGMV / totalOrders : 0,
    cancelRate,
    channels,
  }
}

export interface ChannelDailyTrend {
  date: string
  gmv: number
  orders: number
}

export async function getDailyTrend(channel?: string, dr?: DateRange | null): Promise<ChannelDailyTrend[]> {
  const rows = await fetchOrderRows(channel, dr)

  const orderMap = new Map<string, { date: string | null; amount: number; cancelled: boolean }>()
  for (const r of rows) {
    if (!orderMap.has(r.orderId)) {
      orderMap.set(r.orderId, {
        date: r.orderDate,
        amount: r.totalAmount ?? 0,
        cancelled: (r.orderStatus ?? '').includes('ยกเลิก'),
      })
    }
  }

  const dateMap = new Map<string, { gmv: number; orders: number }>()
  for (const o of orderMap.values()) {
    if (o.cancelled || !o.date) continue
    const day = o.date.slice(0, 10)
    const d = dateMap.get(day) ?? { gmv: 0, orders: 0 }
    d.gmv += o.amount; d.orders++
    dateMap.set(day, d)
  }

  return [...dateMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, v]) => ({ date, ...v }))
}

export interface TopProduct {
  productName: string
  sku: string | null
  gmv: number
  orders: number
  channel: string
}

export async function getTopProducts(channel?: string, limit = 10, dr?: DateRange | null): Promise<TopProduct[]> {
  const rows = await fetchOrderRows(channel, dr)

  const prodMap = new Map<string, TopProduct>()
  const countedOrders = new Map<string, Set<string>>()

  for (const r of rows) {
    if ((r.orderStatus ?? '').includes('ยกเลิก')) continue
    const name = r.productName ?? 'ไม่ระบุ'
    const key = `${r.channel}|${name}`
    const orders = countedOrders.get(key) ?? new Set()
    const isNewOrder = !orders.has(r.orderId)
    if (isNewOrder) orders.add(r.orderId)
    countedOrders.set(key, orders)
    const existing = prodMap.get(key)
    if (!existing) {
      prodMap.set(key, { productName: name, sku: r.sku, gmv: r.totalAmount ?? 0, orders: isNewOrder ? 1 : 0, channel: r.channel })
    } else {
      existing.gmv += r.totalAmount ?? 0
      if (isNewOrder) existing.orders++
    }
  }

  return [...prodMap.values()]
    .sort((a, b) => b.gmv - a.gmv)
    .slice(0, limit)
}

export interface OrderStatusBreakdown {
  status: string
  count: number
  gmv: number
}

export async function getOrderStatusBreakdown(channel?: string, dr?: DateRange | null): Promise<OrderStatusBreakdown[]> {
  const rows = await fetchOrderRows(channel, dr)

  const orderMap = new Map<string, { status: string; amount: number }>()
  for (const r of rows) {
    if (!orderMap.has(r.orderId)) {
      orderMap.set(r.orderId, { status: r.orderStatus ?? 'ไม่ระบุ', amount: r.totalAmount ?? 0 })
    }
  }

  const statusMap = new Map<string, { count: number; gmv: number }>()
  for (const o of orderMap.values()) {
    const s = statusMap.get(o.status) ?? { count: 0, gmv: 0 }
    s.count++; s.gmv += o.amount
    statusMap.set(o.status, s)
  }

  return [...statusMap.entries()]
    .map(([status, v]) => ({ status, ...v }))
    .sort((a, b) => b.count - a.count)
}

export interface ChannelSingleKPIs {
  channel: string
  totalGMV: number
  totalOrders: number
  totalCustomers: number
  aov: number
  cancelRate: number
}

// ── LTV Breakdown ────────────────────────────────────────────────────────────
// Uses gosell_customers (all-time, no date filter — LTV is a lifetime metric)
export interface LTVBreakdown {
  totalCustomers: number
  overallLTV: number       // avg total_spend per customer
  oneTimeCount: number     // customers with total_orders = 1
  oneTimeLTV: number       // avg spend of one-time buyers
  repeatCount: number      // customers with total_orders >= 2
  repeatLTV: number        // avg spend of repeat buyers
  repeatRate: number       // repeatCount / totalCustomers
  avgOrdersRepeat: number  // avg orders for repeat buyers
  targetCAC: number        // overallLTV / 3 (3:1 target)
}

export async function getLTVBreakdown(): Promise<LTVBreakdown> {
  const db = getDb()
  const rows = await db
    .select({ totalOrders: gosellCustomers.totalOrders, totalSpend: gosellCustomers.totalSpend })
    .from(gosellCustomers)

  if (rows.length === 0) {
    return { totalCustomers: 0, overallLTV: 0, oneTimeCount: 0, oneTimeLTV: 0, repeatCount: 0, repeatLTV: 0, repeatRate: 0, avgOrdersRepeat: 0, targetCAC: 0 }
  }

  const oneTime = rows.filter(r => r.totalOrders === 1)
  const repeat  = rows.filter(r => r.totalOrders >= 2)

  const avg = (arr: typeof rows) => arr.length > 0 ? arr.reduce((s, r) => s + r.totalSpend, 0) / arr.length : 0
  const overallLTV = avg(rows)

  return {
    totalCustomers: rows.length,
    overallLTV,
    oneTimeCount: oneTime.length,
    oneTimeLTV: avg(oneTime),
    repeatCount: repeat.length,
    repeatLTV: avg(repeat),
    repeatRate: repeat.length / rows.length,
    avgOrdersRepeat: repeat.length > 0 ? repeat.reduce((s, r) => s + r.totalOrders, 0) / repeat.length : 0,
    targetCAC: overallLTV / 3,
  }
}

export async function getChannelLTVBreakdown(channel: string): Promise<LTVBreakdown> {
  const rows = await fetchOrderRows(channel)

  // Group by customerRef — all-time for this channel (LTV is lifetime)
  const custMap = new Map<string, { orders: number; spend: number }>()
  const countedOrders = new Set<string>()
  for (const r of rows) {
    if ((r.orderStatus ?? '').includes('ยกเลิก')) continue
    if (!r.customerRef) continue
    if (countedOrders.has(r.orderId)) continue
    countedOrders.add(r.orderId)
    const c = custMap.get(r.customerRef) ?? { orders: 0, spend: 0 }
    c.orders++
    c.spend += r.totalAmount ?? 0
    custMap.set(r.customerRef, c)
  }

  const all = [...custMap.values()]
  if (all.length === 0) {
    return { totalCustomers: 0, overallLTV: 0, oneTimeCount: 0, oneTimeLTV: 0, repeatCount: 0, repeatLTV: 0, repeatRate: 0, avgOrdersRepeat: 0, targetCAC: 0 }
  }

  const oneTime = all.filter(c => c.orders === 1)
  const repeat  = all.filter(c => c.orders >= 2)
  const avg = (arr: typeof all) => arr.length > 0 ? arr.reduce((s, c) => s + c.spend, 0) / arr.length : 0
  const overallLTV = avg(all)

  return {
    totalCustomers: all.length,
    overallLTV,
    oneTimeCount: oneTime.length,
    oneTimeLTV: avg(oneTime),
    repeatCount: repeat.length,
    repeatLTV: avg(repeat),
    repeatRate: repeat.length / all.length,
    avgOrdersRepeat: repeat.length > 0 ? repeat.reduce((s, c) => s + c.orders, 0) / repeat.length : 0,
    targetCAC: overallLTV / 3,
  }
}

export async function getChannelKPIs(channel: string, dr?: DateRange | null): Promise<ChannelSingleKPIs> {
  const rows = await fetchOrderRows(channel, dr)

  const orderMap = new Map<string, { amount: number; cancelled: boolean; custRef: string | null }>()
  for (const r of rows) {
    if (!orderMap.has(r.orderId)) {
      orderMap.set(r.orderId, {
        amount: r.totalAmount ?? 0,
        cancelled: (r.orderStatus ?? '').includes('ยกเลิก'),
        custRef: r.customerRef,
      })
    }
  }

  const allOrders = [...orderMap.values()]
  const active = allOrders.filter(o => !o.cancelled)
  const uniqueCustomers = new Set(active.map(o => o.custRef).filter(Boolean)).size
  const totalGMV = active.reduce((s, o) => s + o.amount, 0)

  return {
    channel,
    totalGMV,
    totalOrders: active.length,
    totalCustomers: uniqueCustomers,
    aov: active.length > 0 ? totalGMV / active.length : 0,
    cancelRate: allOrders.length > 0 ? (allOrders.length - active.length) / allOrders.length : 0,
  }
}
