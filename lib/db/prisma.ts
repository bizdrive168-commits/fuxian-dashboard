import { getShopeeDbReady } from '@/lib/shopee/db'
import {
  shopeeDaily, shopeeCampaign, shopeeKeyword,
  shopeeProduct, shopeeOrder, shopeeOrderItem, shopeeSyncLog,
} from '@/lib/shopee/db/schema'
import { eq, gte, lte, gt, lt, inArray, like, and, asc, desc, count, sum, isNull, sql } from 'drizzle-orm'

// ── helpers ────────────────────────────────────────────────────────────────────

const ISO_RE = /^\d{4}-\d{2}-\d{2}T/

function toStr(v: unknown): unknown {
  return v instanceof Date ? v.toISOString() : v
}

function parseRow(row: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(row).map(([k, v]) => [
      k,
      typeof v === 'string' && ISO_RE.test(v) ? new Date(v) : v,
    ])
  )
}
function parseRows(rows: Record<string, unknown>[]): Record<string, unknown>[] {
  return rows.map(parseRow)
}

type WhereClause = Record<string, unknown>

function buildConditions(tableObj: Record<string, unknown>, where: WhereClause) {
  const parts: ReturnType<typeof eq>[] = []
  for (const [key, value] of Object.entries(where)) {
    const col = (tableObj as any)[key]
    if (!col) continue
    if (value === null || value === undefined) {
      parts.push(isNull(col) as any)
    } else if (value instanceof Date) {
      parts.push(eq(col, value.toISOString()) as any)
    } else if (typeof value === 'object') {
      const c = value as Record<string, unknown>
      if ('gte' in c) parts.push(gte(col, toStr(c.gte)) as any)
      if ('lte' in c) parts.push(lte(col, toStr(c.lte)) as any)
      if ('gt' in c)  parts.push(gt(col, toStr(c.gt)) as any)
      if ('lt' in c)  parts.push(lt(col, toStr(c.lt)) as any)
      if ('contains' in c) parts.push(like(col, `%${c.contains}%`) as any)
      if ('in' in c)  parts.push(inArray(col, c.in as unknown[]) as any)
    } else {
      parts.push(eq(col, toStr(value)) as any)
    }
  }
  return parts.length > 0 ? and(...parts) : undefined
}

function buildOrderBy(tableObj: Record<string, unknown>, orderBy: unknown) {
  if (!orderBy) return []
  const obs = Array.isArray(orderBy) ? orderBy : [orderBy]
  const result: ReturnType<typeof asc>[] = []
  for (const ob of obs) {
    for (const [key, dir] of Object.entries(ob as Record<string, string>)) {
      const col = (tableObj as any)[key]
      if (!col) continue
      result.push(dir === 'asc' ? asc(col) : desc(col))
    }
  }
  return result
}

function serialize(data: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(data).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : v])
  )
}

// ── table map ─────────────────────────────────────────────────────────────────

type TableName = 'DailyMetric' | 'AdsCampaign' | 'AdsKeyword' | 'Product' | 'Order' | 'OrderItem' | 'SyncLog'

function getTable(name: TableName) {
  switch (name) {
    case 'DailyMetric': return shopeeDaily
    case 'AdsCampaign': return shopeeCampaign
    case 'AdsKeyword':  return shopeeKeyword
    case 'Product':     return shopeeProduct
    case 'Order':       return shopeeOrder
    case 'OrderItem':   return shopeeOrderItem
    case 'SyncLog':     return shopeeSyncLog
    default: throw new Error(`Unknown table: ${name}`)
  }
}

// ── generic table handler ──────────────────────────────────────────────────────

type DbProvider = () => Promise<any>

function makeTable(tableName: TableName, getDb: DbProvider = getShopeeDbReady) {
  return {
    async findMany({ where, orderBy, take, skip, include }: {
      where?: WhereClause; orderBy?: unknown; take?: number; skip?: number; include?: Record<string, unknown>
    } = {}): Promise<any[]> {
      const db = await getDb()
      const table = getTable(tableName) as any
      let q = db.select().from(table) as any
      const cond = where ? buildConditions(table, where) : undefined
      if (cond) q = q.where(cond)
      const obs = buildOrderBy(table, orderBy)
      if (obs.length) q = q.orderBy(...obs)
      if (take !== undefined) q = q.limit(take)
      if (skip !== undefined) q = q.offset(skip)
      const rows = (await q) as Record<string, unknown>[]
      const parsed = parseRows(rows)

      // Handle include (only Order.orderItems supported)
      if (include && tableName === 'Order' && 'orderItems' in include && parsed.length > 0) {
        const takeLim = (include.orderItems as any)?.take
        const ids = parsed.map((r: any) => r.id as number)
        const itemRows = await db.select().from(shopeeOrderItem).where(inArray(shopeeOrderItem.orderId, ids)) as Record<string, unknown>[]
        const itemMap: Record<number, Record<string, unknown>[]> = {}
        for (const item of itemRows) {
          const oid = item.orderId as number
          if (!itemMap[oid]) itemMap[oid] = []
          itemMap[oid].push(parseRow(item))
        }
        return parsed.map((r: any) => ({
          ...r,
          orderItems: (itemMap[r.id] ?? []).slice(0, takeLim ?? undefined),
        }))
      }
      return parsed
    },

    async findFirst({ where, orderBy }: { where?: WhereClause; orderBy?: unknown } = {}): Promise<any> {
      const db = await getDb()
      const table = getTable(tableName) as any
      let q = db.select().from(table) as any
      const cond = where ? buildConditions(table, where) : undefined
      if (cond) q = q.where(cond)
      const obs = buildOrderBy(table, orderBy)
      if (obs.length) q = q.orderBy(...obs)
      q = q.limit(1)
      const rows = await q as Record<string, unknown>[]
      return rows.length > 0 ? parseRow(rows[0]) : null
    },

    async findUnique({ where }: { where: WhereClause }): Promise<any> {
      const db = await getDb()
      const table = getTable(tableName) as any
      let q = db.select().from(table) as any
      const cond = buildConditions(table, where)
      if (cond) q = q.where(cond)
      const rows = await q.limit(1) as Record<string, unknown>[]
      return rows.length > 0 ? parseRow(rows[0]) : null
    },

    async count({ where }: { where?: WhereClause } = {}): Promise<number> {
      const db = await getDb()
      const table = getTable(tableName) as any
      let q = db.select({ n: count() }).from(table) as any
      const cond = where ? buildConditions(table, where) : undefined
      if (cond) q = q.where(cond)
      const rows = await q as { n: number }[]
      return rows[0]?.n ?? 0
    },

    async create({ data }: { data: Record<string, unknown> }): Promise<any> {
      const db = await getDb()
      const table = getTable(tableName) as any
      const rows = await db.insert(table).values(serialize(data) as any).returning() as Record<string, unknown>[]
      return rows[0] ? parseRow(rows[0]) : null
    },

    async createMany({ data }: { data: Record<string, unknown>[] }): Promise<{ count: number }> {
      const db = await getDb()
      const table = getTable(tableName) as any
      if (data.length === 0) return { count: 0 }
      // Turso batch insert: chunk to avoid too-large queries
      const CHUNK = 50
      for (let i = 0; i < data.length; i += CHUNK) {
        await db.insert(table).values(data.slice(i, i + CHUNK).map(serialize) as any)
      }
      return { count: data.length }
    },

    async update({ where, data }: { where: WhereClause; data: Record<string, unknown> }): Promise<any> {
      const db = await getDb()
      const table = getTable(tableName) as any
      const cond = buildConditions(table, where)
      let q = db.update(table).set(serialize(data) as any) as any
      if (cond) q = q.where(cond)
      const rows = await q.returning() as Record<string, unknown>[]
      return rows[0] ? parseRow(rows[0]) : null
    },

    async deleteMany({ where }: { where?: WhereClause } = {}): Promise<{ count: number }> {
      const db = await getDb()
      const table = getTable(tableName) as any
      let q = db.delete(table) as any
      const cond = where ? buildConditions(table, where) : undefined
      if (cond) q = q.where(cond)
      await q
      return { count: 0 }
    },

    async groupBy({ by, _count, _sum, where, orderBy, take }: {
      by: string[]; _count?: boolean | Record<string, unknown>; _sum?: Record<string, boolean>;
      where?: WhereClause; orderBy?: unknown; take?: number
    }): Promise<any[]> {
      const db = await getDb()
      const table = getTable(tableName) as any

      const selectCols: Record<string, any> = {}
      for (const b of by) { if (table[b]) selectCols[b] = table[b] }
      if (_count) selectCols._count = count()
      if (_sum) {
        for (const k of Object.keys(_sum)) {
          if (table[k]) selectCols[`_sum_${k}`] = sum(table[k])
        }
      }

      let q = db.select(selectCols).from(table) as any
      const cond = where ? buildConditions(table, where) : undefined
      if (cond) q = q.where(cond)
      const groupCols = by.map(b => table[b]).filter(Boolean)
      if (groupCols.length) q = q.groupBy(...groupCols)

      if (orderBy) {
        const ob = Array.isArray(orderBy) ? orderBy[0] : orderBy
        if ((ob as any)?._count) {
          const dir = Object.values((ob as any)._count)[0] as string
          q = q.orderBy(dir === 'desc' ? desc(count()) : asc(count()))
        } else {
          const obs2 = buildOrderBy(table, orderBy)
          if (obs2.length) q = q.orderBy(...obs2)
        }
      }
      if (take) q = q.limit(take)

      const rows = await q as Record<string, unknown>[]
      return rows.map(r => {
        const out: Record<string, unknown> = {}
        for (const b of by) out[b] = r[b]
        if (_count) out._count = r._count
        if (_sum) {
          out._sum = {}
          for (const k of Object.keys(_sum)) {
            ;(out._sum as any)[k] = Number(r[`_sum_${k}`] ?? 0)
          }
        }
        return out
      })
    },
  }
}

// ── exports ────────────────────────────────────────────────────────────────────

function makeClient(getDb: DbProvider = getShopeeDbReady) {
  return {
    user:          makeTable('SyncLog', getDb) as any,
    apiConnection: makeTable('SyncLog', getDb) as any,
    order:         makeTable('Order', getDb),
    orderItem:     makeTable('OrderItem', getDb),
    product:       makeTable('Product', getDb),
    adsCampaign:   makeTable('AdsCampaign', getDb),
    adsKeyword:    makeTable('AdsKeyword', getDb),
    dailyMetric:   makeTable('DailyMetric', getDb),
    syncLog:       makeTable('SyncLog', getDb),
    settings:      makeTable('SyncLog', getDb) as any,
  }
}

export const prisma = {
  ...makeClient(),
  async $transaction<T>(fn: (tx: ReturnType<typeof makeClient>) => Promise<T>): Promise<T> {
    const db = await getShopeeDbReady()
    return db.transaction(async (tx) => fn(makeClient(async () => tx)))
  },
}
