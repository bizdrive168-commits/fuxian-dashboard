import { getDb } from '../db'
import { gosellCustomers, campaigns } from '../db/schema'
import { sql, gte, lte, and } from 'drizzle-orm'
import { createHash } from 'crypto'

export interface LTVMetrics {
  hasData: boolean
  totalCustomers: number
  oneTimeCustomers: number
  repeatCustomers: number
  repeatRate: number          // %
  ltvOverall: number          // avg spend per customer
  ltvOneTime: number
  ltvRepeat: number
  ltvMultiplier: number       // repeat LTV / one-time LTV
  cac: number                 // adSpend / total customers
  ltvCacRatio: number         // ltvOverall / cac
  ltvCacTarget: number        // 3.0
  adSpendTotal: number
  breakdown: Array<{ label: string; customers: number; ltv: number; pct: number }>
}

export async function computeLTV(fromDate?: string, toDate?: string): Promise<LTVMetrics> {
  const db = getDb()

  // Fetch all customers
  const allCustomers = await db.select().from(gosellCustomers)

  const empty: LTVMetrics = {
    hasData: false,
    totalCustomers: 0, oneTimeCustomers: 0, repeatCustomers: 0, repeatRate: 0,
    ltvOverall: 0, ltvOneTime: 0, ltvRepeat: 0, ltvMultiplier: 0,
    cac: 0, ltvCacRatio: 0, ltvCacTarget: 3.0, adSpendTotal: 0,
    breakdown: [],
  }
  if (!allCustomers.length) return empty

  // Segment
  const oneTimers = allCustomers.filter(c => c.totalOrders === 1)
  const repeaters = allCustomers.filter(c => c.totalOrders >= 2)

  const avg = (arr: typeof allCustomers) =>
    arr.length ? arr.reduce((s, c) => s + c.totalSpend, 0) / arr.length : 0

  const ltvOverall = avg(allCustomers)
  const ltvOneTime = avg(oneTimers)
  const ltvRepeat = avg(repeaters)

  // Ad spend (use all campaigns if no date filter, else filter by date range)
  let adSpendQuery = db.select({ total: sql<number>`sum(${campaigns.adSpend})` }).from(campaigns)
  // Always fetch total regardless of date range for CAC
  const adSpendResult = await adSpendQuery
  const adSpendTotal = adSpendResult[0]?.total ?? 0

  const cac = allCustomers.length > 0 ? adSpendTotal / allCustomers.length : 0
  const ltvCacRatio = cac > 0 ? ltvOverall / cac : 0

  // Breakdown by order count bucket
  const buckets = [
    { label: '1 ครั้ง', min: 1, max: 1 },
    { label: '2–3 ครั้ง', min: 2, max: 3 },
    { label: '4–6 ครั้ง', min: 4, max: 6 },
    { label: '7+ ครั้ง', min: 7, max: 9999 },
  ]
  const breakdown = buckets.map(b => {
    const group = allCustomers.filter(c => c.totalOrders >= b.min && c.totalOrders <= b.max)
    return {
      label: b.label,
      customers: group.length,
      ltv: avg(group),
      pct: allCustomers.length > 0 ? (group.length / allCustomers.length) * 100 : 0,
    }
  }).filter(b => b.customers > 0)

  return {
    hasData: true,
    totalCustomers: allCustomers.length,
    oneTimeCustomers: oneTimers.length,
    repeatCustomers: repeaters.length,
    repeatRate: (repeaters.length / allCustomers.length) * 100,
    ltvOverall,
    ltvOneTime,
    ltvRepeat,
    ltvMultiplier: ltvOneTime > 0 ? ltvRepeat / ltvOneTime : 0,
    cac,
    ltvCacRatio,
    ltvCacTarget: 3.0,
    adSpendTotal,
    breakdown,
  }
}

// Hash customer identifier (phone or email) — SHA-256, no reversibility
export function hashCustomerRef(raw: string): string {
  return createHash('sha256').update(raw.toLowerCase().trim()).digest('hex')
}

// Upsert a batch of customers from GoSell
export interface GoSellCustomerInput {
  ref: string       // phone or email (will be hashed)
  totalOrders: number
  totalSpend: number
  firstOrderDate: string
  lastOrderDate: string
}

export async function upsertGoSellCustomers(customers: GoSellCustomerInput[]): Promise<number> {
  const db = getDb()
  const now = new Date().toISOString()
  let upserted = 0

  for (const c of customers) {
    const customerRef = hashCustomerRef(c.ref)
    const avgOrderValue = c.totalOrders > 0 ? c.totalSpend / c.totalOrders : 0

    await db.insert(gosellCustomers).values({
      customerRef,
      totalOrders: c.totalOrders,
      totalSpend: c.totalSpend,
      firstOrderDate: c.firstOrderDate,
      lastOrderDate: c.lastOrderDate,
      avgOrderValue,
      source: 'gosell',
      createdAt: now,
      updatedAt: now,
    }).onConflictDoUpdate({
      target: gosellCustomers.customerRef,
      set: {
        totalOrders: c.totalOrders,
        totalSpend: c.totalSpend,
        lastOrderDate: c.lastOrderDate,
        avgOrderValue,
        updatedAt: now,
      },
    })
    upserted++
  }
  return upserted
}
