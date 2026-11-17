import { chromium } from 'playwright'
import { readFileSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const BASE = 'http://localhost:3002'

async function run() {
  const browser = await chromium.launch({ headless: true })
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()

  console.log('1. Opening login page...')
  await page.goto(`${BASE}/tiktok/login`, { waitUntil: 'networkidle' })
  await page.screenshot({ path: '/tmp/01-login.png', fullPage: true })
  console.log('   Screenshot: /tmp/01-login.png')

  // Login
  console.log('2. Logging in...')
  if (!process.env.TEST_ADMIN_EMAIL || !process.env.TEST_ADMIN_PASSWORD) {
    throw new Error('TEST_ADMIN_EMAIL and TEST_ADMIN_PASSWORD are required')
  }
  await page.fill('input[type="email"], input[name="email"]', process.env.TEST_ADMIN_EMAIL)
  await page.fill('input[type="password"], input[name="password"]', process.env.TEST_ADMIN_PASSWORD)
  await page.click('button[type="submit"]')
  await page.waitForNavigation({ waitUntil: 'networkidle' }).catch(() => {})
  await page.screenshot({ path: '/tmp/02-after-login.png', fullPage: true })
  console.log('   URL after login:', page.url())
  console.log('   Screenshot: /tmp/02-after-login.png')

  // Go to TikTok dashboard
  console.log('3. Navigating to TikTok dashboard...')
  await page.goto(`${BASE}/tiktok/dashboard`, { waitUntil: 'networkidle' })
  await page.screenshot({ path: '/tmp/03-tiktok-dashboard.png', fullPage: true })
  console.log('   Screenshot: /tmp/03-tiktok-dashboard.png')

  // Go to upload page
  console.log('4. Navigating to upload page...')
  await page.goto(`${BASE}/tiktok/dashboard/upload`, { waitUntil: 'networkidle' })
  await page.screenshot({ path: '/tmp/04-upload-page.png', fullPage: true })
  console.log('   Screenshot: /tmp/04-upload-page.png')
  console.log('   Page title:', await page.title())

  // Try uploading income file
  const incomeFile = '/Users/macmini/Downloads/income_20260615115947(UTC+7).xlsx'
  console.log('5. Uploading Income Statement file...')
  try {
    // Find the income upload input
    const inputs = await page.$$('input[type="file"]')
    console.log(`   Found ${inputs.length} file inputs`)

    if (inputs.length >= 4) {
      // inputs: [ads, orders, gosell, income]
      await inputs[3].setInputFiles(incomeFile)
      await page.waitForTimeout(3000)
      await page.screenshot({ path: '/tmp/05-after-income-upload.png', fullPage: true })
      console.log('   Screenshot: /tmp/05-after-income-upload.png')
    } else if (inputs.length > 0) {
      await inputs[0].setInputFiles(incomeFile)
      await page.waitForTimeout(3000)
      await page.screenshot({ path: '/tmp/05-after-upload.png', fullPage: true })
      console.log('   Screenshot: /tmp/05-after-upload.png')
    }
  } catch (e) {
    console.log('   Upload error:', e.message)
  }

  // Try uploading GoSell file
  const goSellFile = '/Users/macmini/Downloads/Export Orders 2026-06-15 034941.xlsx'
  console.log('6. Uploading GoSell Orders file...')
  try {
    const inputs = await page.$$('input[type="file"]')
    if (inputs.length >= 3) {
      await inputs[2].setInputFiles(goSellFile)
      await page.waitForTimeout(5000)
      await page.screenshot({ path: '/tmp/06-after-gosell-upload.png', fullPage: true })
      console.log('   Screenshot: /tmp/06-after-gosell-upload.png')
    }
  } catch (e) {
    console.log('   GoSell upload error:', e.message)
  }

  // Wait for GoSell to finish and take final screenshot
  console.log('7. Waiting for GoSell upload to complete...')
  await page.waitForTimeout(10000)
  await page.screenshot({ path: '/tmp/07-gosell-done.png', fullPage: true })
  console.log('   Screenshot: /tmp/07-gosell-done.png')

  // Navigate to TikTok dashboard overview to see populated data
  console.log('8. Checking TikTok dashboard after uploads...')
  await page.goto(`${BASE}/tiktok/dashboard`, { waitUntil: 'networkidle' })
  await page.screenshot({ path: '/tmp/08-dashboard-after.png', fullPage: true })
  console.log('   Screenshot: /tmp/08-dashboard-after.png')

  await browser.close()
  console.log('\nDone! Check screenshots in /tmp/')
}

run().catch(err => {
  console.error('Error:', err)
  process.exit(1)
})
