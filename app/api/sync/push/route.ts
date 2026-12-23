// รับข้อมูลจาก local script (shopee-dashboard-sync.py) ที่รันบน Mac
// script ใช้ Playwright + Chrome cookies ดึงข้อมูลแล้ว POST มาที่นี่
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db/prisma'
import { validateSyncPayload } from '@/lib/sync/validatePayload'
import { requireSecret } from '@/lib/security/secrets'

export async function POST(req: NextRequest) {
  let syncSecret: string
  try {
    syncSecret = requireSecret('SYNC_SECRET', process.env.SYNC_SECRET)
  } catch {
    return Response.json({ error: 'Sync is not configured' }, { status: 503 })
  }
  if (req.headers.get('x-sync-secret') !== syncSecret) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const { type, data, platform = 'shopee', preserve = [] } = await req.json()
    const validationError = validateSyncPayload(type, data, platform)
    if (validationError) {
      return Response.json({ error: validationError }, { status: 422 })
    }
    let saved = 0

    // สรุปการยกเลิก/คืนเงิน — เก็บ snapshot ล่าสุดต่อ platform
    // NOTE: ตาราง shopee_sync_logs มีแค่ platform/dataType/syncStatus/totalRecords/createdAt
    // จึงเก็บ JSON ไว้ในคอลัมน์ syncStatus (text) ที่มีจริง
    if (type === 'cancellations' && data && typeof data === 'object') {
      await prisma.syncLog.create({
        data: {
          platform,
          dataType: 'cancellation_snapshot',
          syncStatus: JSON.stringify(data),
          totalRecords: Number(data.totalCases ?? 0),
          createdAt: new Date(),
        },
      })
      return Response.json({ success: true, type, saved: 1 })
    }

    // Facebook: หน้าวิเคราะห์แอด — snapshot รวม ads breakdown + ยอดขายจากบอท เก็บเป็น JSON
    // เก็บเฉพาะตัวล่าสุด (snapshot ละ ~2MB — ปล่อยสะสมทุกวัน DB บวม)
    if (type === 'fb_ads' && data && typeof data === 'object') {
      await prisma.syncLog.deleteMany({
        where: { platform: 'facebook', dataType: 'fb_ads_snapshot' },
      })
      await prisma.syncLog.create({
        data: {
          platform: 'facebook',
          dataType: 'fb_ads_snapshot',
          syncStatus: JSON.stringify(data),
          totalRecords: Array.isArray(data.campaigns) ? data.campaigns.length : 0,
          createdAt: new Date(),
        },
      })
      return Response.json({ success: true, type, saved: 1 })
    }

    await prisma.$transaction(async (db) => {
    if (type === 'daily_metrics' && Array.isArray(data)) {
      // preserve: ชื่อฟิลด์ที่ "ห้ามเขียนทับด้วย 0" — ใช้ตอน collector ดึงมาได้ไม่ครบ
      // เช่น หน้าโฆษณาล่มแต่ยอดขายดึงได้ ถ้าปล่อยให้ push adSpend=0 ทับ ค่าแอดที่เคยถูกต้องจะหายทั้งเดือน
      const keep: string[] = Array.isArray(preserve) ? preserve : []
      const previous = new Map<string, any>()
      // ยอดขายจากแอด (adsGmv) เก็บใน rawDataJson — รอบไหนดึงฝั่งแอดไม่ได้ (null) ให้คงค่าเดิมของวันนั้น
      const needPrev = keep.length > 0 || data.some((d: any) => typeof d?.adsGmv !== 'number')
      if (needPrev) {
        const old = await db.dailyMetric.findMany({ where: { platform } })
        for (const o of old as any[]) {
          previous.set(new Date(o.date).toISOString().slice(0, 10), o)
        }
      }
      const adsJson = (d: any): string | null => {
        const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : null
        let adsGmv = num(d.adsGmv), adsOrders = num(d.adsOrders)
        if (adsGmv === null) {
          try { const prev = JSON.parse(previous.get(String(d.date).slice(0, 10))?.rawDataJson ?? 'null'); adsGmv = num(prev?.adsGmv); adsOrders = num(prev?.adsOrders) } catch { /* ไม่มีค่าเดิม */ }
        }
        return adsGmv === null ? null : JSON.stringify({ adsGmv, adsOrders })
      }
      const kept = (d: any, field: string, incoming: number) => {
        if (!keep.includes(field) || incoming) return incoming
        const prev = previous.get(String(d.date).slice(0, 10))
        return prev?.[field] ?? incoming
      }

      // ลบเฉพาะช่วงวันที่ push เข้ามา — เดิมลบทั้ง platform ทำให้ push ช่วงสั้น
      // (เช่น รันมือ 7 วัน) ล้างประวัติ 90 วันหายเกลี้ยง (เจอจริง 2026-08-13)
      // แทนที่เฉพาะวันที่ได้รับจริง: วันที่ขาดระหว่างช่วงต้องอยู่รอดเช่นกัน
      const times = data.map((d: any) => new Date(d.date).getTime()).filter((t: number) => Number.isFinite(t))
      if (times.length > 0) {
        await db.dailyMetric.deleteMany({ where: {
          platform,
          date: { in: [...new Set(times.map((time: number) => new Date(time).toISOString()))] },
        } })
      }
      await db.dailyMetric.createMany({
        data: data.map((d: any) => ({
          platform,
          date: new Date(d.date),
          gmv: d.gmv ?? 0,
          // netSales/cancelledOrders/returnedOrders ไม่มีข้อมูลจริงระดับวันจาก collector
          // (ยอดยกเลิกมาจาก cancel-sync เป็น snapshot แยก /api/dashboard ไปต่อให้แล้ว)
          // เคยเขียน netSales = gmv และ unitsSold = orders ทำให้ "ยอดสุทธิ" เป็นสำเนา GMV
          // และ "ชิ้นต่อออเดอร์" ได้ 1.00 เป๊ะทุกสัปดาห์ — เก็บ 0 ไว้ดีกว่าโชว์เลขที่ไม่จริง
          netSales: d.netSales ?? 0,
          adSpend: kept(d, 'adSpend', d.adSpend ?? d.cost ?? 0),
          orders: d.orders ?? 0,
          paidOrders: d.orders ?? 0,
          cancelledOrders: 0,
          returnedOrders: 0,
          unitsSold: d.unitsSold ?? 0,
          impressions: d.impressions ?? d.impression ?? 0,
          clicks: d.clicks ?? d.click ?? 0,
          ctr: d.ctr ?? 0,
          roas: d.roas ?? 0,
          averageOrderValue: (d.orders ?? 0) > 0 ? (d.gmv ?? 0) / d.orders : 0,
          rawDataJson: adsJson(d),
        })),
      })
      saved = data.length
    }

    if (type === 'orders' && Array.isArray(data)) {
      // ลบเฉพาะ order items ของ platform นี้: หา order id ก่อน (shim ไม่รองรับ relation filter)
      const oldOrders = await db.order.findMany({ where: { platform } })
      const oldIds = oldOrders.map((o: any) => o.id)
      if (oldIds.length > 0) await db.orderItem.deleteMany({ where: { orderId: { in: oldIds } } })
      await db.order.deleteMany({ where: { platform } })
      for (const o of data) {
        const created = await db.order.create({
          data: {
            platform,
            orderId: String(o.order_sn ?? o.orderId ?? o.id),
            orderStatus: o.order_status ?? o.status ?? 'PAID',
            createTime: new Date(typeof o.create_time === 'number' ? o.create_time * 1000 : o.create_time),
            totalAmount: o.total_amount ?? o.totalAmount ?? 0,
            buyerUsername: o.buyer_username ?? o.buyerUsername ?? '',
            buyerRegion: o.region ?? o.buyerRegion ?? '',
          },
        })
        const items = o.items ?? o.item_list ?? []
        if (items.length > 0) {
          await db.orderItem.createMany({
            data: items.map((it: any) => ({
              orderId: created.id,
              itemId: String(it.item_id ?? it.itemId ?? ''),
              itemName: it.item_name ?? it.name ?? '',
              modelId: String(it.model_id ?? ''),
              modelName: it.model_name ?? '',
              sku: it.sku ?? '',
              quantity: it.quantity ?? 1,
              price: it.price ?? it.order_price ?? 0,
              originalPrice: it.original_price ?? it.price ?? 0,
            })),
          })
        }
      }
      saved = data.length
    }

    if (type === 'products' && Array.isArray(data)) {
      await db.product.deleteMany({ where: { platform } })
      await db.product.createMany({
        data: data.map((p: any) => ({
          platform,
          itemId: String(p.item_id ?? p.itemId ?? ''),
          itemName: p.item_name ?? p.name ?? '',
          status: p.status === 1 ? 'active' : (p.status ?? 'active'),
          categoryId: String(p.category_id ?? ''),
          price: p.price ?? 0,
          stock: p.stock ?? 0,
          itemImage: p.image_url ?? p.itemImage ?? null,
          unitsSold: p.l30dSales ?? p.orders ?? p.unitsSold ?? p.sold ?? 0,
          gmv: p.gmv ?? 0,
          netSales: p.gmv ?? 0,
          orders: p.orders ?? 0,
          adSpend: p.adSpend ?? 0,
          impressions: p.impressions ?? 0,
          clicks: p.clicks ?? 0,
          ctr: p.ctr ?? 0,
          roas: p.roas ?? 0,
          rawDataJson: JSON.stringify({
            soldTotal: p.soldTotal ?? 0,
            l30dSales: p.l30dSales ?? 0,
            l30dImpressions: p.l30dImpressions ?? 0,
            l30dConversion: p.l30dConversion ?? 0,
            // ตาราง shopee_products ไม่มีคอลัมน์รูป — เก็บใน JSON ให้ dashboard ใช้
            imageUrl: p.image_url ?? p.itemImage ?? null,
          }),
        })),
      })
      saved = data.length
    }

    if (type === 'campaigns' && Array.isArray(data)) {
      await db.adsCampaign.deleteMany({ where: { platform } })
      if (data.length > 0) {
        await db.adsCampaign.createMany({
          data: data.map((c: any) => ({
            platform,
            // script sends pre-processed (already divided by UNIT) values
            campaignId: String(c.campaignid ?? c.campaign_id ?? c.id ?? ''),
            campaignName: c.campaignname ?? c.campaign_name ?? c.name ?? '',
            campaignType: c.campaigntype ?? c.biddingStrategy ?? 'PRODUCT_ADS',
            campaignStatus: c.state ?? c.status ?? 'active',
            budget: c.dailyBudget ?? c.budget ?? 0,
            adSpend: c.adSpend ?? c.cost ?? 0,
            gmv: c.gmv ?? 0,
            orders: c.orders ?? c.broad_order ?? 0,
            impressions: c.impressions ?? c.impression ?? 0,
            clicks: c.clicks ?? c.click ?? 0,
            roas: c.roas ?? 0,
            ctr: c.ctr ?? 0,
            cpc: c.cpc ?? 0,
          })),
        })
      }
      saved = data.length
    }
    })

    // อัปเดต lastSyncAt เป็นเรื่องเสริม — ใน Turso ตาราง ApiConnection ถูก map ไป sync_logs
    // ที่ไม่มีคอลัมน์นี้ จึง fail ได้ ไม่ควรทำให้ทั้ง sync พัง (ข้อมูลจริงเซฟไปแล้ว)
    try {
      const conn = await prisma.apiConnection.findFirst({ where: { userId: 1 } })
      if (conn) await prisma.apiConnection.update({ where: { id: conn.id }, data: { lastSyncAt: new Date() } })
    } catch { /* ignore: non-critical */ }

    await prisma.syncLog.create({
      data: {
        platform, syncType: 'auto', dataType: type, syncStatus: 'success',
        totalRecords: saved, successRecords: saved, failedRecords: 0,
        createdAt: new Date(), startedAt: new Date(), finishedAt: new Date(), durationSeconds: 0, triggeredBy: 'local_script',
      },
    })

    return Response.json({ success: true, saved, type })
  } catch (e: any) {
    return Response.json({ error: e.message }, { status: 500 })
  }
}
