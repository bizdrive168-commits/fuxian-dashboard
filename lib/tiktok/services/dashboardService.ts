import { getDb } from '../db'
import { campaigns, products, videos, creators } from '../db/schema'
import { and, gte, lte, sql, desc } from 'drizzle-orm'
import { safeDivide } from '../../utils/safeDivide'
import { format, subDays } from 'date-fns'

interface DateFilter {
  from: string
  to: string
}

async function getCampaignData(date: DateFilter, platform?: string) {
  const conditions = [
    gte(campaigns.date, date.from),
    lte(campaigns.date, date.to),
  ]
  if (platform && platform !== 'all') conditions.push(sql`${campaigns.platform} = ${platform}`)
  return getDb().select().from(campaigns).where(and(...conditions))
}

export async function getDashboardKPIs(date: DateFilter, platform?: string) {
  const rows = await getCampaignData(date, platform)

  const totalGMV = rows.reduce((s, r) => s + r.gmv, 0)
  const totalAdSpend = rows.reduce((s, r) => s + r.adSpend, 0)
  const totalOrders = rows.reduce((s, r) => s + r.orders, 0)
  const totalImpressions = rows.reduce((s, r) => s + r.impressions, 0)
  const totalClicks = rows.reduce((s, r) => s + r.clicks, 0)

  return {
    totalGMV,
    totalAdSpend,
    totalOrders,
    roas: safeDivide(totalGMV, totalAdSpend),
    totalImpressions,
    totalClicks,
    ctr: safeDivide(totalClicks * 100, totalImpressions),
    costPerOrder: safeDivide(totalAdSpend, totalOrders),
    conversionRate: safeDivide(totalOrders * 100, totalClicks),
  }
}

export async function getDailyTrend(date: DateFilter, platform?: string) {
  const rows = await getCampaignData(date, platform)

  const byDate: Record<string, { date: string; gmv: number; adSpend: number; orders: number; roas: number }> = {}

  for (const r of rows) {
    if (!byDate[r.date]) {
      byDate[r.date] = { date: r.date, gmv: 0, adSpend: 0, orders: 0, roas: 0 }
    }
    byDate[r.date].gmv += r.gmv
    byDate[r.date].adSpend += r.adSpend
    byDate[r.date].orders += r.orders
  }

  return Object.values(byDate)
    .map(d => ({ ...d, roas: safeDivide(d.gmv, d.adSpend) }))
    .sort((a, b) => a.date.localeCompare(b.date))
}

export async function getTopCampaigns(date: DateFilter, limit = 10) {
  const rows = await getCampaignData(date)
  const byId: Record<string, { id: string; name: string; objective: string; status: string; gmv: number; adSpend: number; orders: number; impressions: number; clicks: number }> = {}

  for (const r of rows) {
    if (!byId[r.campaignId]) {
      byId[r.campaignId] = { id: r.campaignId, name: r.campaignName, objective: r.campaignObjective || '', status: r.campaignStatus, gmv: 0, adSpend: 0, orders: 0, impressions: 0, clicks: 0 }
    }
    byId[r.campaignId].gmv += r.gmv
    byId[r.campaignId].adSpend += r.adSpend
    byId[r.campaignId].orders += r.orders
    byId[r.campaignId].impressions += r.impressions
    byId[r.campaignId].clicks += r.clicks
  }

  return Object.values(byId)
    .map(c => ({
      ...c,
      roas: safeDivide(c.gmv, c.adSpend),
      ctr: safeDivide(c.clicks * 100, c.impressions),
      costPerOrder: safeDivide(c.adSpend, c.orders),
      conversionRate: safeDivide(c.orders * 100, c.clicks),
    }))
    .sort((a, b) => b.gmv - a.gmv)
    .slice(0, limit)
}

export async function getTopProducts(date: DateFilter, limit = 10) {
  const conditions = [
    gte(products.date, date.from),
    lte(products.date, date.to),
  ]
  const rows = await getDb().select().from(products).where(and(...conditions))
  const byId: Record<string, { id: string; name: string; image: string | null; gmv: number; orders: number; adSpend: number; impressions: number; clicks: number }> = {}

  for (const r of rows) {
    if (!byId[r.productId]) {
      byId[r.productId] = { id: r.productId, name: r.productName, image: r.productImage, gmv: 0, orders: 0, adSpend: 0, impressions: 0, clicks: 0 }
    }
    byId[r.productId].gmv += r.gmv
    byId[r.productId].orders += r.orders
    byId[r.productId].adSpend += r.adSpend
    byId[r.productId].impressions += r.impressions
    byId[r.productId].clicks += r.clicks
  }

  return Object.values(byId)
    .map(p => ({
      ...p,
      roas: safeDivide(p.gmv, p.adSpend),
      conversionRate: safeDivide(p.orders * 100, p.clicks),
    }))
    .sort((a, b) => b.gmv - a.gmv)
    .slice(0, limit)
}

export async function getTopVideos(date: DateFilter, limit = 10) {
  const conditions = [
    gte(videos.date, date.from),
    lte(videos.date, date.to),
  ]
  const rows = await getDb().select().from(videos).where(and(...conditions))
  const byId: Record<string, {
    id: string; name: string; thumbnail: string | null; postTime: string | null; campaignId: string | null; creatorId: string | null
    gmv: number; orders: number; adSpend: number; impressions: number; clicks: number
    view2s: number; view6s: number; view25: number; view50: number; view75: number; view100: number; count: number
  }> = {}

  for (const r of rows) {
    const key = r.videoId.split('_').slice(0, 2).join('_')
    if (!byId[key]) {
      byId[key] = { id: key, name: r.videoName, thumbnail: r.thumbnailUrl, postTime: r.postTime, campaignId: r.campaignId, creatorId: r.creatorId, gmv: 0, orders: 0, adSpend: 0, impressions: 0, clicks: 0, view2s: 0, view6s: 0, view25: 0, view50: 0, view75: 0, view100: 0, count: 0 }
    }
    byId[key].gmv += r.gmv
    byId[key].orders += r.orders
    byId[key].adSpend += r.adSpend
    byId[key].impressions += r.impressions
    byId[key].clicks += r.clicks
    byId[key].view2s += r.viewRate2s
    byId[key].view6s += r.viewRate6s
    byId[key].view25 += r.viewRate25
    byId[key].view50 += r.viewRate50
    byId[key].view75 += r.viewRate75
    byId[key].view100 += r.viewRate100
    byId[key].count++
  }

  return Object.values(byId)
    .map(v => ({
      ...v,
      roas: safeDivide(v.gmv, v.adSpend),
      ctr: safeDivide(v.clicks * 100, v.impressions),
      viewRate2s: safeDivide(v.view2s, v.count),
      viewRate6s: safeDivide(v.view6s, v.count),
      viewRate25: safeDivide(v.view25, v.count),
      viewRate50: safeDivide(v.view50, v.count),
      viewRate75: safeDivide(v.view75, v.count),
      viewRate100: safeDivide(v.view100, v.count),
    }))
    .sort((a, b) => b.gmv - a.gmv)
    .slice(0, limit)
}

export async function getTopCreators(date: DateFilter, limit = 10) {
  const conditions = [
    gte(creators.date, date.from),
    lte(creators.date, date.to),
  ]
  const rows = await getDb().select().from(creators).where(and(...conditions))
  const byId: Record<string, { id: string; name: string; account: string | null; gmv: number; orders: number; impressions: number; clicks: number; videos: number; count: number; roas: number }> = {}

  for (const r of rows) {
    if (!byId[r.creatorId]) {
      byId[r.creatorId] = { id: r.creatorId, name: r.creatorName, account: r.tiktokAccount, gmv: 0, orders: 0, impressions: 0, clicks: 0, videos: 0, count: 0, roas: 0 }
    }
    byId[r.creatorId].gmv += r.gmv
    byId[r.creatorId].orders += r.orders
    byId[r.creatorId].impressions += r.impressions
    byId[r.creatorId].clicks += r.clicks
    byId[r.creatorId].videos += r.numberOfVideos
    byId[r.creatorId].roas += r.roas
    byId[r.creatorId].count++
  }

  return Object.values(byId)
    .map(c => ({
      ...c,
      ctr: safeDivide(c.clicks * 100, c.impressions),
      conversionRate: safeDivide(c.orders * 100, c.clicks),
      avgRoas: safeDivide(c.roas, c.count),
    }))
    .sort((a, b) => b.gmv - a.gmv)
    .slice(0, limit)
}

export async function getCampaignSpendBreakdown(date: DateFilter) {
  const top = await getTopCampaigns(date, 8)
  return top.map(c => ({ name: c.name.substring(0, 20) + (c.name.length > 20 ? '…' : ''), value: Math.round(c.adSpend) }))
}

export async function getProductGMVBreakdown(date: DateFilter) {
  const top = await getTopProducts(date, 8)
  return top.map(p => ({ name: p.name.substring(0, 20) + (p.name.length > 20 ? '…' : ''), value: Math.round(p.gmv) }))
}
