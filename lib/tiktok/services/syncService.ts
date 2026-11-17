import { getDb } from '../db'
import { campaigns, products, videos, creators, syncLogs, apiConnections } from '../db/schema'
import {
  generateMockCampaigns,
  generateMockProducts,
  generateMockVideos,
  generateMockCreators,
} from './mockApiService'
import {
  fetchAllCampaignData,
  fetchAllAdData,
  validateToken,
  type TikTokConnection,
} from './tiktokAdsApiService'
import { decryptValue } from '../../utils/maskSecret'
import { format } from 'date-fns'
import { eq } from 'drizzle-orm'

function now() {
  return format(new Date(), "yyyy-MM-dd'T'HH:mm:ss")
}

export type SyncResult = {
  success: boolean
  syncStatus: 'success' | 'partial' | 'failed'
  totalRecords: number
  successRecords: number
  failedRecords: number
  errorMessage?: string
  durationSeconds: number
}

// ─── Mock Sync ────────────────────────────────────────────────────────────────

export async function syncMockData(triggeredBy = 'user'): Promise<SyncResult> {
  const startedAt = now()
  const startMs = Date.now()
  let totalRecords = 0
  let successRecords = 0
  let failedRecords = 0
  let errorMessage: string | undefined

  try {
    const mockCampaigns = generateMockCampaigns()
    totalRecords += mockCampaigns.length
    for (const c of mockCampaigns) {
      try {
        await getDb().insert(campaigns).values({
          platform: 'mock', campaignId: c.campaign_id, campaignName: c.campaign_name,
          campaignStatus: c.campaign_status, campaignObjective: c.campaign_objective, date: c.date,
          adSpend: c.ad_spend, gmv: c.gmv, orders: c.orders, impressions: c.impressions,
          clicks: c.clicks, ctr: c.ctr, roas: c.roas, costPerOrder: c.cost_per_order,
          conversionRate: c.conversion_rate, currency: c.currency,
          rawDataJson: JSON.stringify(c), createdAt: now(), updatedAt: now(),
        }).onConflictDoNothing()
        successRecords++
      } catch { failedRecords++ }
    }

    const mockProducts = generateMockProducts()
    totalRecords += mockProducts.length
    for (const p of mockProducts) {
      try {
        await getDb().insert(products).values({
          platform: 'mock', productId: p.product_id, productName: p.product_name,
          productImage: p.product_image, date: p.date, campaignId: p.campaign_id,
          gmv: p.gmv, orders: p.orders, adSpend: p.ad_spend, impressions: p.impressions,
          clicks: p.clicks, roas: p.roas, conversionRate: p.conversion_rate, currency: p.currency,
          rawDataJson: JSON.stringify(p), createdAt: now(), updatedAt: now(),
        }).onConflictDoNothing()
        successRecords++
      } catch { failedRecords++ }
    }

    const mockVideos = generateMockVideos()
    totalRecords += mockVideos.length
    for (const v of mockVideos) {
      try {
        await getDb().insert(videos).values({
          platform: 'mock', videoId: v.video_id, videoName: v.video_name,
          thumbnailUrl: v.thumbnail_url, postTime: v.post_time, campaignId: v.campaign_id,
          creatorId: v.creator_id, date: v.date, gmv: v.gmv, orders: v.orders,
          adSpend: v.ad_spend, impressions: v.impressions, clicks: v.clicks, ctr: v.ctr,
          roas: v.roas, viewRate2s: v.view_rate_2s, viewRate6s: v.view_rate_6s,
          viewRate25: v.view_rate_25, viewRate50: v.view_rate_50, viewRate75: v.view_rate_75,
          viewRate100: v.view_rate_100, rawDataJson: JSON.stringify(v), createdAt: now(), updatedAt: now(),
        }).onConflictDoNothing()
        successRecords++
      } catch { failedRecords++ }
    }

    const mockCreators = generateMockCreators()
    totalRecords += mockCreators.length
    for (const cr of mockCreators) {
      try {
        await getDb().insert(creators).values({
          platform: 'mock', creatorId: cr.creator_id, creatorName: cr.creator_name,
          tiktokAccount: cr.tiktok_account, date: cr.date, gmv: cr.gmv, orders: cr.orders,
          impressions: cr.impressions, clicks: cr.clicks, ctr: cr.ctr,
          conversionRate: cr.conversion_rate, roas: cr.roas, numberOfVideos: cr.number_of_videos,
          rawDataJson: JSON.stringify(cr), createdAt: now(), updatedAt: now(),
        }).onConflictDoNothing()
        successRecords++
      } catch { failedRecords++ }
    }
  } catch (err) {
    errorMessage = err instanceof Error ? err.message : 'Unknown error'
  }

  const durationSeconds = Math.round((Date.now() - startMs) / 1000)
  const syncStatus = errorMessage ? 'failed' : failedRecords > 0 ? 'partial' : 'success'

  await getDb().insert(syncLogs).values({
    platform: 'mock', syncType: 'manual', syncStatus,
    totalRecords, successRecords, failedRecords, errorMessage: errorMessage || null,
    startedAt, finishedAt: now(), durationSeconds, triggeredBy, createdAt: now(),
  })

  return { success: !errorMessage, syncStatus, totalRecords, successRecords, failedRecords, errorMessage, durationSeconds }
}

// ─── TikTok Ads Sync ──────────────────────────────────────────────────────────

export async function syncTikTokAdsData(
  userId: number,
  triggeredBy = 'user',
  months = 6
): Promise<SyncResult> {
  const startedAt = now()
  const startMs = Date.now()
  let totalRecords = 0
  let successRecords = 0
  let failedRecords = 0
  let errorMessage: string | undefined

  // Load connection from DB
  const [conn] = await getDb().select()
    .from(apiConnections)
    .where(eq(apiConnections.userId, userId))
    .limit(1)

  if (!conn || !conn.advertiserId || !conn.accessTokenEncrypted) {
    const msg = 'ยังไม่ได้ตั้งค่า TikTok Ads API Connection กรุณาไปที่หน้า API Connection'
    await getDb().insert(syncLogs).values({
      platform: 'tiktok_ads', syncType: 'manual', syncStatus: 'failed',
      totalRecords: 0, successRecords: 0, failedRecords: 0, errorMessage: msg,
      startedAt, finishedAt: now(), durationSeconds: 0, triggeredBy, createdAt: now(),
    })
    return { success: false, syncStatus: 'failed', totalRecords: 0, successRecords: 0, failedRecords: 0, errorMessage: msg, durationSeconds: 0 }
  }

  const tiktokConn: TikTokConnection = {
    advertiserId: conn.advertiserId,
    accessToken: decryptValue(conn.accessTokenEncrypted),
  }

  try {
    // 1. Validate token first
    const validation = await validateToken(tiktokConn)
    if (!validation.valid) {
      throw new Error(validation.error || 'Token validation failed')
    }

    // 2. Sync Campaign data (6 months in monthly chunks)
    const campaignData = await fetchAllCampaignData(tiktokConn, months)
    totalRecords += campaignData.length

    for (const c of campaignData) {
      try {
        await getDb().insert(campaigns).values({
          platform: 'tiktok_ads',
          campaignId: c.campaign_id,
          campaignName: c.campaign_name,
          campaignStatus: c.campaign_status,
          campaignObjective: c.campaign_objective,
          date: c.date,
          adSpend: c.ad_spend,
          gmv: c.gmv,
          orders: c.orders,
          impressions: c.impressions,
          clicks: c.clicks,
          ctr: c.ctr,
          roas: c.roas,
          costPerOrder: c.cost_per_order,
          conversionRate: c.conversion_rate,
          currency: c.currency,
          rawDataJson: JSON.stringify(c),
          createdAt: now(),
          updatedAt: now(),
        }).onConflictDoNothing()
        successRecords++
      } catch { failedRecords++ }
    }

    // 3. Sync Ad/Video data (6 months)
    const adData = await fetchAllAdData(tiktokConn, months)
    totalRecords += adData.length

    for (const v of adData) {
      try {
        await getDb().insert(videos).values({
          platform: 'tiktok_ads',
          videoId: v.video_id,
          videoName: v.video_name,
          thumbnailUrl: null,
          postTime: v.date + 'T00:00:00',
          campaignId: v.campaign_id,
          creatorId: null,
          date: v.date,
          gmv: v.gmv,
          orders: v.orders,
          adSpend: v.ad_spend,
          impressions: v.impressions,
          clicks: v.clicks,
          ctr: v.ctr,
          roas: v.roas,
          viewRate2s: v.view_rate_2s,
          viewRate6s: v.view_rate_6s,
          viewRate25: v.view_rate_25,
          viewRate50: v.view_rate_50,
          viewRate75: v.view_rate_75,
          viewRate100: v.view_rate_100,
          rawDataJson: JSON.stringify(v),
          createdAt: now(),
          updatedAt: now(),
        }).onConflictDoNothing()
        successRecords++
      } catch { failedRecords++ }
    }

    // 4. Update connection last_sync_at
    await getDb().update(apiConnections)
      .set({ lastSyncAt: now(), connectionStatus: 'connected', updatedAt: now() })
      .where(eq(apiConnections.userId, userId))

  } catch (err) {
    errorMessage = err instanceof Error ? err.message : 'Unknown error'

    // Update connection status if token error
    if (errorMessage.includes('หมดอาย') || errorMessage.includes('token') || errorMessage.includes('Token')) {
      await getDb().update(apiConnections)
        .set({ connectionStatus: 'token_expired', updatedAt: now() })
        .where(eq(apiConnections.userId, userId))
    } else {
      await getDb().update(apiConnections)
        .set({ connectionStatus: 'failed', updatedAt: now() })
        .where(eq(apiConnections.userId, userId))
    }
  }

  const durationSeconds = Math.round((Date.now() - startMs) / 1000)
  const syncStatus: 'success' | 'partial' | 'failed' = errorMessage ? 'failed' : failedRecords > 0 ? 'partial' : 'success'

  await getDb().insert(syncLogs).values({
    platform: 'tiktok_ads', syncType: 'manual', syncStatus,
    totalRecords, successRecords, failedRecords, errorMessage: errorMessage || null,
    startedAt, finishedAt: now(), durationSeconds, triggeredBy, createdAt: now(),
  })

  return { success: !errorMessage, syncStatus, totalRecords, successRecords, failedRecords, errorMessage, durationSeconds }
}

// ─── Auto-detect and run correct sync ─────────────────────────────────────────

export async function autoSync(
  userId: number,
  platform: string,
  triggeredBy = 'user',
  months = 6
): Promise<SyncResult> {
  if (platform === 'mock') {
    return syncMockData(triggeredBy)
  }

  if (platform === 'tiktok_ads') {
    return syncTikTokAdsData(userId, triggeredBy, months)
  }

  return {
    success: false,
    syncStatus: 'failed',
    totalRecords: 0,
    successRecords: 0,
    failedRecords: 0,
    errorMessage: `Platform "${platform}" ยังไม่รองรับ`,
    durationSeconds: 0,
  }
}
