import 'dotenv/config'
import path from 'path'
import { PrismaClient } from '@prisma/client'
import { PrismaLibSql } from '@prisma/adapter-libsql'
import bcrypt from 'bcryptjs'
import {
  generateMockOrders,
  generateMockProducts,
  generateMockCampaigns,
  generateMockKeywords,
  generateMockDailyMetrics,
  generateMockOrderItems,
} from '../lib/services/mockShopeeApiService'

const dbUrl = process.env.DATABASE_URL ?? `file:${path.resolve(__dirname, '../dev.db')}`
const authToken = process.env.DATABASE_AUTH_TOKEN
const adapter = new PrismaLibSql({ url: dbUrl, ...(authToken ? { authToken } : {}) })
const prisma = new PrismaClient({ adapter } as ConstructorParameters<typeof PrismaClient>[0])

async function main() {
  console.log('🌱 Seeding database...')

  // Admin user
  const adminEmail = process.env.ADMIN_INITIAL_EMAIL
  const adminPassword = process.env.ADMIN_INITIAL_PASSWORD
  if (!adminEmail || !adminPassword || adminPassword.length < 16) {
    throw new Error('ADMIN_INITIAL_EMAIL and ADMIN_INITIAL_PASSWORD (16+ characters) are required')
  }
  const hash = await bcrypt.hash(adminPassword, 12)
  const user = await prisma.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: { name: 'Admin', email: adminEmail, passwordHash: hash, role: 'admin' },
  })
  console.log('✅ User created:', user.email)

  // API Connection (mock)
  await prisma.apiConnection.upsert({
    where: { id: 1 },
    update: {},
    create: {
      userId: user.id,
      platform: 'mock',
      shopId: 'mock_shop',
      region: 'TH',
      connectionStatus: 'connected',
    },
  })

  // Settings
  await prisma.settings.upsert({
    where: { id: 1 },
    update: {},
    create: {
      userId: user.id,
      defaultDateRange: 'last_7_days',
      autoSyncEnabled: false,
      autoSyncInterval: 'manual',
      currency: 'THB',
      timezone: 'Asia/Bangkok',
      roasAlertThreshold: 1.0,
      lowStockThreshold: 10,
      demoMode: true,
      theme: 'dark',
    },
  })

  // Daily metrics
  console.log('📊 Generating daily metrics...')
  await prisma.dailyMetric.deleteMany()
  const dailyMetrics = generateMockDailyMetrics(30)
  await prisma.dailyMetric.createMany({ data: dailyMetrics })
  console.log(`✅ ${dailyMetrics.length} daily metrics created`)

  // Products
  console.log('📦 Generating products...')
  await prisma.product.deleteMany()
  const products = generateMockProducts(50)
  await prisma.product.createMany({ data: products })
  console.log(`✅ ${products.length} products created`)

  // Campaigns
  console.log('📢 Generating campaigns...')
  await prisma.adsCampaign.deleteMany()
  const campaigns = generateMockCampaigns(20)
  await prisma.adsCampaign.createMany({ data: campaigns })
  console.log(`✅ ${campaigns.length} campaigns created`)

  // Keywords
  console.log('🔑 Generating keywords...')
  await prisma.adsKeyword.deleteMany()
  const keywords = generateMockKeywords(100)
  await prisma.adsKeyword.createMany({ data: keywords })
  console.log(`✅ ${keywords.length} keywords created`)

  // Orders + items
  console.log('🛒 Generating orders...')
  await prisma.orderItem.deleteMany()
  await prisma.order.deleteMany()
  const orders = generateMockOrders(300)
  for (const order of orders) {
    const created = await prisma.order.create({ data: order })
    const items = generateMockOrderItems(created.id, 3)
    await prisma.orderItem.createMany({ data: items })
  }
  console.log(`✅ 300 orders + items created`)

  // Sync log
  await prisma.syncLog.create({
    data: {
      platform: 'mock',
      syncType: 'manual',
      dataType: 'all',
      syncStatus: 'success',
      totalRecords: 300 + 50 + 20 + 100 + 30,
      successRecords: 300 + 50 + 20 + 100 + 30,
      failedRecords: 0,
      startedAt: new Date(),
      finishedAt: new Date(),
      durationSeconds: 2.5,
      triggeredBy: 'seed',
    },
  })

  console.log('🎉 Seed complete!')
}

main()
  .catch((e) => { console.error(e); process.exit(1) })
  .finally(() => prisma.$disconnect())
