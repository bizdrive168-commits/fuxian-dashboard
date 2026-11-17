import { pgTable, text, integer, doublePrecision, serial, boolean } from 'drizzle-orm/pg-core'

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: text('role').notNull().default('admin'),
  createdAt: text('created_at').notNull().default(''),
  updatedAt: text('updated_at').notNull().default(''),
})

export const apiConnections = pgTable('api_connections', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').notNull(),
  platform: text('platform').notNull(), // tiktok_ads | tiktok_shop | tiktok_affiliate | mock
  appKey: text('app_key'),
  appSecretEncrypted: text('app_secret_encrypted'),
  accessTokenEncrypted: text('access_token_encrypted'),
  refreshTokenEncrypted: text('refresh_token_encrypted'),
  shopId: text('shop_id'),
  advertiserId: text('advertiser_id'),
  businessId: text('business_id'),
  apiBaseUrl: text('api_base_url'),
  connectionStatus: text('connection_status').notNull().default('not_connected'), // connected | failed | token_expired | not_connected
  tokenExpiredAt: text('token_expired_at'),
  lastSyncAt: text('last_sync_at'),
  createdAt: text('created_at').notNull().default(''),
  updatedAt: text('updated_at').notNull().default(''),
})

export const campaigns = pgTable('campaigns', {
  id: serial('id').primaryKey(),
  platform: text('platform').notNull(),
  campaignId: text('campaign_id').notNull(),
  campaignName: text('campaign_name').notNull(),
  campaignStatus: text('campaign_status').notNull().default('active'),
  campaignObjective: text('campaign_objective'),
  date: text('date').notNull(),
  adSpend: doublePrecision('ad_spend').notNull().default(0),
  gmv: doublePrecision('gmv').notNull().default(0),
  orders: integer('orders').notNull().default(0),
  impressions: integer('impressions').notNull().default(0),
  clicks: integer('clicks').notNull().default(0),
  ctr: doublePrecision('ctr').notNull().default(0),
  roas: doublePrecision('roas').notNull().default(0),
  costPerOrder: doublePrecision('cost_per_order').notNull().default(0),
  conversionRate: doublePrecision('conversion_rate').notNull().default(0),
  currency: text('currency').notNull().default('THB'),
  rawDataJson: text('raw_data_json'),
  createdAt: text('created_at').notNull().default(''),
  updatedAt: text('updated_at').notNull().default(''),
})

export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  platform: text('platform').notNull(),
  productId: text('product_id').notNull(),
  productName: text('product_name').notNull(),
  productImage: text('product_image'),
  date: text('date').notNull(),
  campaignId: text('campaign_id'),
  gmv: doublePrecision('gmv').notNull().default(0),
  orders: integer('orders').notNull().default(0),
  adSpend: doublePrecision('ad_spend').notNull().default(0),
  impressions: integer('impressions').notNull().default(0),
  clicks: integer('clicks').notNull().default(0),
  roas: doublePrecision('roas').notNull().default(0),
  conversionRate: doublePrecision('conversion_rate').notNull().default(0),
  currency: text('currency').notNull().default('THB'),
  rawDataJson: text('raw_data_json'),
  createdAt: text('created_at').notNull().default(''),
  updatedAt: text('updated_at').notNull().default(''),
})

export const videos = pgTable('videos', {
  id: serial('id').primaryKey(),
  platform: text('platform').notNull(),
  videoId: text('video_id').notNull(),
  videoName: text('video_name').notNull(),
  thumbnailUrl: text('thumbnail_url'),
  postTime: text('post_time'),
  campaignId: text('campaign_id'),
  creatorId: text('creator_id'),
  date: text('date').notNull(),
  gmv: doublePrecision('gmv').notNull().default(0),
  orders: integer('orders').notNull().default(0),
  adSpend: doublePrecision('ad_spend').notNull().default(0),
  impressions: integer('impressions').notNull().default(0),
  clicks: integer('clicks').notNull().default(0),
  ctr: doublePrecision('ctr').notNull().default(0),
  roas: doublePrecision('roas').notNull().default(0),
  viewRate2s: doublePrecision('view_rate_2s').notNull().default(0),
  viewRate6s: doublePrecision('view_rate_6s').notNull().default(0),
  viewRate25: doublePrecision('view_rate_25').notNull().default(0),
  viewRate50: doublePrecision('view_rate_50').notNull().default(0),
  viewRate75: doublePrecision('view_rate_75').notNull().default(0),
  viewRate100: doublePrecision('view_rate_100').notNull().default(0),
  rawDataJson: text('raw_data_json'),
  createdAt: text('created_at').notNull().default(''),
  updatedAt: text('updated_at').notNull().default(''),
})

export const creators = pgTable('creators', {
  id: serial('id').primaryKey(),
  platform: text('platform').notNull(),
  creatorId: text('creator_id').notNull(),
  creatorName: text('creator_name').notNull(),
  tiktokAccount: text('tiktok_account'),
  date: text('date').notNull(),
  gmv: doublePrecision('gmv').notNull().default(0),
  orders: integer('orders').notNull().default(0),
  impressions: integer('impressions').notNull().default(0),
  clicks: integer('clicks').notNull().default(0),
  ctr: doublePrecision('ctr').notNull().default(0),
  conversionRate: doublePrecision('conversion_rate').notNull().default(0),
  roas: doublePrecision('roas').notNull().default(0),
  numberOfVideos: integer('number_of_videos').notNull().default(0),
  rawDataJson: text('raw_data_json'),
  createdAt: text('created_at').notNull().default(''),
  updatedAt: text('updated_at').notNull().default(''),
})

export const syncLogs = pgTable('sync_logs', {
  id: serial('id').primaryKey(),
  platform: text('platform').notNull(),
  syncType: text('sync_type').notNull().default('manual'), // manual | scheduled
  syncStatus: text('sync_status').notNull().default('pending'), // pending | success | failed | partial
  totalRecords: integer('total_records').notNull().default(0),
  successRecords: integer('success_records').notNull().default(0),
  failedRecords: integer('failed_records').notNull().default(0),
  errorMessage: text('error_message'),
  startedAt: text('started_at').notNull().default(''),
  finishedAt: text('finished_at'),
  durationSeconds: integer('duration_seconds'),
  triggeredBy: text('triggered_by').notNull().default('user'),
  createdAt: text('created_at').notNull().default(''),
})

export const settings = pgTable('settings', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').notNull(),
  defaultDateRange: text('default_date_range').notNull().default('last_7_days'),
  autoSyncEnabled: boolean('auto_sync_enabled').notNull().default(false),
  autoSyncInterval: text('auto_sync_interval').notNull().default('manual'),
  currency: text('currency').notNull().default('THB'),
  timezone: text('timezone').notNull().default('Asia/Bangkok'),
  roasAlertThreshold: doublePrecision('roas_alert_threshold').notNull().default(1.5),
  demoMode: boolean('demo_mode').notNull().default(true),
  theme: text('theme').notNull().default('dark'),
  createdAt: text('created_at').notNull().default(''),
  updatedAt: text('updated_at').notNull().default(''),
})

// GoSell customer table — stores only anonymous aggregated data (no PII)
// customerRef = SHA-256 hash of phone or email from GoSell (hashed on import, not reversible)
export const gosellCustomers = pgTable('gosell_customers', {
  id: serial('id').primaryKey(),
  customerRef: text('customer_ref').notNull().unique(),  // hashed identifier
  totalOrders: integer('total_orders').notNull().default(0),
  totalSpend: doublePrecision('total_spend').notNull().default(0),
  firstOrderDate: text('first_order_date'),
  lastOrderDate: text('last_order_date'),
  avgOrderValue: doublePrecision('avg_order_value').notNull().default(0),
  source: text('source').notNull().default('gosell'),
  createdAt: text('created_at').notNull().default(''),
  updatedAt: text('updated_at').notNull().default(''),
})

// GoSell raw orders — imported from Excel export (/app/tools/export-orders)
// One row per order-line-item (GoSell exports one row per product per order)
export const gosellOrders = pgTable('gosell_orders', {
  id: serial('id').primaryKey(),
  orderId: text('order_id').notNull(),
  channel: text('channel').notNull(),          // Shopee | Tiktok Shop | ...
  customerId: text('customer_id'),
  customerRef: text('customer_ref'),           // SHA-256 hash of phone
  orderStatus: text('order_status'),
  paymentStatus: text('payment_status'),
  orderDate: text('order_date'),               // วันที่สั่งซื้อ
  totalAmount: doublePrecision('total_amount').default(0), // รวมทั้งสิ้น (Col 52)
  productName: text('product_name'),
  sku: text('sku'),
  quantity: integer('quantity').default(1),
  createdAt: text('created_at').notNull().default(''),
  // ข้อมูลจัดส่ง — ใช้โดยเว็บเช็คพัสดุ (fuxian-track)
  trackingNumber: text('tracking_number'),
  courier: text('courier'),
  shippingStatus: text('shipping_status'),
  recipientName: text('recipient_name'),
  phoneHash: text('phone_hash'),        // sha256 ของเบอร์ที่ normalize แล้ว (ตัวเลขล้วน ขึ้นต้น 0)
  phoneLast4: text('phone_last4'),
  shipDate: text('ship_date'),
  orderTime: text('order_time'),
})

export type User = typeof users.$inferSelect
export type ApiConnection = typeof apiConnections.$inferSelect
export type Campaign = typeof campaigns.$inferSelect
export type Product = typeof products.$inferSelect
export type Video = typeof videos.$inferSelect
export type Creator = typeof creators.$inferSelect
export type SyncLog = typeof syncLogs.$inferSelect
export type Settings = typeof settings.$inferSelect
export type GosellCustomer = typeof gosellCustomers.$inferSelect
export type GosellOrder = typeof gosellOrders.$inferSelect
