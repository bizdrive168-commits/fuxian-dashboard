import { NextRequest, NextResponse } from 'next/server'
import { computeLTV, upsertGoSellCustomers } from '@/lib/tiktok/services/ltvService'
import { getDb } from '@/lib/tiktok/db'
import { gosellCustomers } from '@/lib/tiktok/db/schema'

// GET — return LTV metrics
export async function GET() {
  const metrics = await computeLTV()
  return NextResponse.json(metrics)
}

// POST — import customer data from GoSell
// Body: { customers: [{ ref, totalOrders, totalSpend, firstOrderDate, lastOrderDate }] }
// ref can be phone or email — hashed server-side (SHA-256), never stored in plain text
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })

  const customers = body.customers
  if (!Array.isArray(customers) || customers.length === 0) {
    return NextResponse.json({ error: 'customers array required' }, { status: 400 })
  }

  // Validate fields
  const valid = customers.filter(
    (c: any) => c.ref && typeof c.totalOrders === 'number' && typeof c.totalSpend === 'number'
  )

  if (valid.length === 0) {
    return NextResponse.json({ error: 'No valid customer records' }, { status: 400 })
  }

  const count = await upsertGoSellCustomers(valid)
  const metrics = await computeLTV()

  return NextResponse.json({ success: true, imported: count, metrics })
}

// DELETE — clear all GoSell customer data
export async function DELETE() {
  const db = getDb()
  await db.delete(gosellCustomers)
  return NextResponse.json({ success: true })
}
