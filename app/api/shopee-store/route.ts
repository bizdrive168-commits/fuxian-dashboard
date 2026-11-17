import { NextRequest } from 'next/server'
import { put, list, del } from '@vercel/blob'

const BLOB_PATH = 'shopee-store/data.json'

interface RawStore {
  daily: any[]
  campaigns: any[]
  income: any[]
  lastUpdated: string
}

const EMPTY: RawStore = { daily: [], campaigns: [], income: [], lastUpdated: '' }

function hasToken() {
  return !!process.env.BLOB_READ_WRITE_TOKEN
}

async function readStore(): Promise<RawStore> {
  if (!hasToken()) return EMPTY
  try {
    const { blobs } = await list({ prefix: 'shopee-store/' })
    const blob = blobs.find(b => b.pathname === BLOB_PATH)
    if (!blob) return EMPTY
    const res = await fetch(blob.url, {
      headers: { Authorization: `Bearer ${process.env.BLOB_READ_WRITE_TOKEN}` },
      cache: 'no-store',
    })
    if (!res.ok) return EMPTY
    return await res.json()
  } catch {
    return EMPTY
  }
}

async function writeStore(store: RawStore) {
  await put(BLOB_PATH, JSON.stringify(store), {
    access: 'private',
    contentType: 'application/json',
    addRandomSuffix: false,
  })
}

function mergeByKey<T extends Record<string, any>>(existing: T[], incoming: T[], key: string) {
  const map = new Map(existing.map(r => [r[key], r]))
  let added = 0, updated = 0, skipped = 0
  for (const row of incoming) {
    const k = row[key]
    if (map.has(k)) {
      if (JSON.stringify(map.get(k)) !== JSON.stringify(row)) { map.set(k, row); updated++ }
      else skipped++
    } else {
      map.set(k, row); added++
    }
  }
  return { merged: Array.from(map.values()), added, updated, skipped }
}

export async function GET() {
  if (!hasToken()) {
    return Response.json({ error: 'BLOB_NOT_CONFIGURED', daily: [], campaigns: [], income: [], lastUpdated: '' })
  }
  const store = await readStore()
  return Response.json(store)
}

export async function POST(req: NextRequest) {
  if (!hasToken()) {
    return Response.json({ error: 'BLOB_NOT_CONFIGURED — กรุณาเพิ่ม Vercel Blob ใน project' }, { status: 503 })
  }
  try {
    const body = await req.json()
    const { daily = [], campaigns = [], income = [] } = body

    const store = await readStore()

    const d = mergeByKey(store.daily, daily, 'date')
    const c = mergeByKey(store.campaigns, campaigns, 'name')
    const i = mergeByKey(store.income, income, 'orderId')

    const newStore: RawStore = {
      daily: d.merged.sort((a, b) => a.date.localeCompare(b.date)),
      campaigns: c.merged,
      income: i.merged,
      lastUpdated: new Date().toISOString(),
    }

    await writeStore(newStore)

    return Response.json({
      success: true,
      daily: { added: d.added, updated: d.updated },
      campaigns: { added: c.added, updated: c.updated },
      income: { added: i.added, skipped: i.skipped },
      totals: { days: newStore.daily.length, campaigns: newStore.campaigns.length, orders: newStore.income.length },
    })
  } catch (e: any) {
    return Response.json({ error: e.message }, { status: 500 })
  }
}

export async function DELETE() {
  if (!hasToken()) return Response.json({ error: 'BLOB_NOT_CONFIGURED' }, { status: 503 })
  try {
    const { blobs } = await list({ prefix: 'shopee-store/' })
    await Promise.all(blobs.map(b => del(b.url)))
    return Response.json({ success: true })
  } catch (e: any) {
    return Response.json({ error: e.message }, { status: 500 })
  }
}
