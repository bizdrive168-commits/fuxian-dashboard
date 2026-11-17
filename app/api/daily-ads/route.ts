import { readDailyAds } from '@/lib/daily-ads/source'

export const runtime = 'nodejs'
export const maxDuration = 60

export async function GET() {
  try {
    return Response.json(await readDailyAds(), { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'อ่านชีตไม่สำเร็จ' }, { status: 502, headers: { 'Cache-Control': 'no-store' } })
  }
}
