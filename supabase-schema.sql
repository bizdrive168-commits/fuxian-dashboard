-- ============================================================
-- Shopee Dashboard — Supabase Schema
-- รันใน Supabase SQL Editor: https://supabase.com/dashboard/project/qpcpeovsbxnvvayotpoe/sql
-- ============================================================

-- User
CREATE TABLE IF NOT EXISTS "User" (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  "passwordHash" TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin',
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ApiConnection
CREATE TABLE IF NOT EXISTS "ApiConnection" (
  id BIGSERIAL PRIMARY KEY,
  "userId" BIGINT NOT NULL REFERENCES "User"(id),
  platform TEXT NOT NULL DEFAULT 'mock',
  "partnerId" TEXT,
  "partnerKeyEncrypted" TEXT,
  "accessTokenEncrypted" TEXT,
  "refreshTokenEncrypted" TEXT,
  "shopId" TEXT,
  "merchantId" TEXT,
  "apiBaseUrl" TEXT,
  region TEXT DEFAULT 'TH',
  "connectionStatus" TEXT DEFAULT 'not_connected',
  "tokenExpiredAt" TIMESTAMPTZ,
  "lastSyncAt" TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Order
CREATE TABLE IF NOT EXISTS "Order" (
  id BIGSERIAL PRIMARY KEY,
  platform TEXT NOT NULL DEFAULT 'shopee',
  "shopId" TEXT NOT NULL DEFAULT 'mock_shop',
  "orderId" TEXT UNIQUE NOT NULL,
  "orderStatus" TEXT NOT NULL,
  "createTime" TIMESTAMPTZ NOT NULL,
  "paidTime" TIMESTAMPTZ,
  "shipByDate" TIMESTAMPTZ,
  "buyerUsername" TEXT,
  "buyerRegion" TEXT,
  "totalAmount" FLOAT NOT NULL DEFAULT 0,
  "netAmount" FLOAT NOT NULL DEFAULT 0,
  "voucherDiscount" FLOAT NOT NULL DEFAULT 0,
  "shippingFee" FLOAT NOT NULL DEFAULT 0,
  "paymentMethod" TEXT,
  "cancelReason" TEXT,
  "refundStatus" TEXT,
  "rawDataJson" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- OrderItem
CREATE TABLE IF NOT EXISTS "OrderItem" (
  id BIGSERIAL PRIMARY KEY,
  "orderId" BIGINT NOT NULL REFERENCES "Order"(id),
  "itemId" TEXT NOT NULL,
  "itemName" TEXT NOT NULL,
  "skuId" TEXT,
  "skuName" TEXT,
  quantity INT NOT NULL DEFAULT 1,
  "itemPrice" FLOAT NOT NULL DEFAULT 0,
  "totalPrice" FLOAT NOT NULL DEFAULT 0,
  "discountAmount" FLOAT NOT NULL DEFAULT 0,
  "rawDataJson" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Product
CREATE TABLE IF NOT EXISTS "Product" (
  id BIGSERIAL PRIMARY KEY,
  platform TEXT NOT NULL DEFAULT 'shopee',
  "shopId" TEXT NOT NULL DEFAULT 'mock_shop',
  "itemId" TEXT NOT NULL,
  "itemName" TEXT NOT NULL,
  "itemImage" TEXT,
  "categoryId" TEXT,
  "categoryName" TEXT,
  "skuId" TEXT,
  "skuName" TEXT,
  stock INT NOT NULL DEFAULT 0,
  price FLOAT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  date TIMESTAMPTZ,
  gmv FLOAT NOT NULL DEFAULT 0,
  "netSales" FLOAT NOT NULL DEFAULT 0,
  orders INT NOT NULL DEFAULT 0,
  "unitsSold" INT NOT NULL DEFAULT 0,
  "adSpend" FLOAT NOT NULL DEFAULT 0,
  impressions INT NOT NULL DEFAULT 0,
  clicks INT NOT NULL DEFAULT 0,
  ctr FLOAT NOT NULL DEFAULT 0,
  roas FLOAT NOT NULL DEFAULT 0,
  "conversionRate" FLOAT NOT NULL DEFAULT 0,
  "refundRate" FLOAT NOT NULL DEFAULT 0,
  "rawDataJson" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- AdsCampaign
CREATE TABLE IF NOT EXISTS "AdsCampaign" (
  id BIGSERIAL PRIMARY KEY,
  platform TEXT NOT NULL DEFAULT 'shopee',
  "shopId" TEXT NOT NULL DEFAULT 'mock_shop',
  "campaignId" TEXT NOT NULL,
  "campaignName" TEXT NOT NULL,
  "campaignType" TEXT NOT NULL DEFAULT 'search_ads',
  "campaignStatus" TEXT NOT NULL DEFAULT 'active',
  "startDate" TIMESTAMPTZ,
  "endDate" TIMESTAMPTZ,
  budget FLOAT NOT NULL DEFAULT 0,
  "adSpend" FLOAT NOT NULL DEFAULT 0,
  gmv FLOAT NOT NULL DEFAULT 0,
  orders INT NOT NULL DEFAULT 0,
  impressions INT NOT NULL DEFAULT 0,
  clicks INT NOT NULL DEFAULT 0,
  ctr FLOAT NOT NULL DEFAULT 0,
  cpc FLOAT NOT NULL DEFAULT 0,
  cpm FLOAT NOT NULL DEFAULT 0,
  roas FLOAT NOT NULL DEFAULT 0,
  "costPerOrder" FLOAT NOT NULL DEFAULT 0,
  "conversionRate" FLOAT NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'THB',
  "rawDataJson" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- AdsKeyword
CREATE TABLE IF NOT EXISTS "AdsKeyword" (
  id BIGSERIAL PRIMARY KEY,
  platform TEXT NOT NULL DEFAULT 'shopee',
  "shopId" TEXT NOT NULL DEFAULT 'mock_shop',
  "campaignId" TEXT NOT NULL,
  keyword TEXT NOT NULL,
  "matchType" TEXT NOT NULL DEFAULT 'broad',
  "bidPrice" FLOAT NOT NULL DEFAULT 0,
  impressions INT NOT NULL DEFAULT 0,
  clicks INT NOT NULL DEFAULT 0,
  ctr FLOAT NOT NULL DEFAULT 0,
  cpc FLOAT NOT NULL DEFAULT 0,
  orders INT NOT NULL DEFAULT 0,
  gmv FLOAT NOT NULL DEFAULT 0,
  roas FLOAT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  "rawDataJson" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- DailyMetric
CREATE TABLE IF NOT EXISTS "DailyMetric" (
  id BIGSERIAL PRIMARY KEY,
  platform TEXT NOT NULL DEFAULT 'shopee',
  "shopId" TEXT NOT NULL DEFAULT 'mock_shop',
  date TIMESTAMPTZ NOT NULL,
  gmv FLOAT NOT NULL DEFAULT 0,
  "netSales" FLOAT NOT NULL DEFAULT 0,
  "adSpend" FLOAT NOT NULL DEFAULT 0,
  orders INT NOT NULL DEFAULT 0,
  "paidOrders" INT NOT NULL DEFAULT 0,
  "cancelledOrders" INT NOT NULL DEFAULT 0,
  "returnedOrders" INT NOT NULL DEFAULT 0,
  "unitsSold" INT NOT NULL DEFAULT 0,
  impressions INT NOT NULL DEFAULT 0,
  clicks INT NOT NULL DEFAULT 0,
  ctr FLOAT NOT NULL DEFAULT 0,
  roas FLOAT NOT NULL DEFAULT 0,
  "costPerOrder" FLOAT NOT NULL DEFAULT 0,
  "averageOrderValue" FLOAT NOT NULL DEFAULT 0,
  "conversionRate" FLOAT NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'THB',
  "rawDataJson" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- SyncLog
CREATE TABLE IF NOT EXISTS "SyncLog" (
  id BIGSERIAL PRIMARY KEY,
  platform TEXT NOT NULL DEFAULT 'mock',
  "syncType" TEXT NOT NULL DEFAULT 'manual',
  "dataType" TEXT NOT NULL,
  "syncStatus" TEXT NOT NULL DEFAULT 'success',
  "totalRecords" INT NOT NULL DEFAULT 0,
  "successRecords" INT NOT NULL DEFAULT 0,
  "failedRecords" INT NOT NULL DEFAULT 0,
  "errorMessage" TEXT,
  "startedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "finishedAt" TIMESTAMPTZ,
  "durationSeconds" FLOAT,
  "triggeredBy" TEXT NOT NULL DEFAULT 'user',
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Settings
CREATE TABLE IF NOT EXISTS "Settings" (
  id BIGSERIAL PRIMARY KEY,
  "userId" BIGINT NOT NULL REFERENCES "User"(id),
  "defaultDateRange" TEXT NOT NULL DEFAULT 'last_7_days',
  "autoSyncEnabled" BOOLEAN NOT NULL DEFAULT FALSE,
  "autoSyncInterval" TEXT NOT NULL DEFAULT 'manual',
  currency TEXT NOT NULL DEFAULT 'THB',
  timezone TEXT NOT NULL DEFAULT 'Asia/Bangkok',
  "roasAlertThreshold" FLOAT NOT NULL DEFAULT 1.0,
  "lowStockThreshold" INT NOT NULL DEFAULT 10,
  "demoMode" BOOLEAN NOT NULL DEFAULT TRUE,
  theme TEXT NOT NULL DEFAULT 'dark',
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Auto-update updatedAt trigger
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN NEW."updatedAt" = NOW(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

DO $$ BEGIN
  CREATE TRIGGER trg_user_upd BEFORE UPDATE ON "User" FOR EACH ROW EXECUTE FUNCTION update_updated_at();
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TRIGGER trg_api_conn_upd BEFORE UPDATE ON "ApiConnection" FOR EACH ROW EXECUTE FUNCTION update_updated_at();
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TRIGGER trg_order_upd BEFORE UPDATE ON "Order" FOR EACH ROW EXECUTE FUNCTION update_updated_at();
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TRIGGER trg_order_item_upd BEFORE UPDATE ON "OrderItem" FOR EACH ROW EXECUTE FUNCTION update_updated_at();
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TRIGGER trg_product_upd BEFORE UPDATE ON "Product" FOR EACH ROW EXECUTE FUNCTION update_updated_at();
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TRIGGER trg_ads_camp_upd BEFORE UPDATE ON "AdsCampaign" FOR EACH ROW EXECUTE FUNCTION update_updated_at();
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TRIGGER trg_ads_kw_upd BEFORE UPDATE ON "AdsKeyword" FOR EACH ROW EXECUTE FUNCTION update_updated_at();
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TRIGGER trg_daily_metric_upd BEFORE UPDATE ON "DailyMetric" FOR EACH ROW EXECUTE FUNCTION update_updated_at();
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TRIGGER trg_settings_upd BEFORE UPDATE ON "Settings" FOR EACH ROW EXECUTE FUNCTION update_updated_at();
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Create the initial administrator through the seed script with
-- ADMIN_INITIAL_EMAIL and ADMIN_INITIAL_PASSWORD. No default credentials.
