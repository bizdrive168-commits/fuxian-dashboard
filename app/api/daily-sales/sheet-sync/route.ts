import { flushSheetSync, verifySheetRetry } from '@/lib/daily-ads/sheet-sync'
export const runtime = 'nodejs'
export const maxDuration = 60
export async function POST(req: Request) {
  const raw = await req.text()
  if (raw.length > 1024 || !verifySheetRetry(raw, req.headers.get('x-sheet-timestamp') ?? '', req.headers.get('x-sheet-signature') ?? '', process.env.GOOGLE_SHEETS_SYNC_SECRET ?? '')) return Response.json({ error: 'Unauthorized' }, { status: 401 })
  return Response.json(await flushSheetSync(3), { headers: { 'Cache-Control': 'private, no-store' } })
}
