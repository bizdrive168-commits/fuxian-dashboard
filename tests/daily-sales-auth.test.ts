import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSalesTicket, readSalesTicket, accessSignature, validAccessSignature } from '../lib/daily-ads/employee-ticket'
import { signEmployeeSession, decodeEmployeeSession, consumeSalesTicket, approvedEmployee } from '../lib/daily-ads/employee-session'
import { SignJWT } from 'jose'
const secret = 'local-sales-bridge-secret-for-tests-2026'
const state = 'a'.repeat(64)
const user = { userId: 'employee-123', email: 'worker@example.test', name: 'Test employee' }
test('employee handoff binds identity, browser state, audience, expiry and signing key', () => {
  const now = Date.now(), token = createSalesTicket(user, state, secret, now)
  assert.equal(readSalesTicket(token, state, secret, now)?.userId, user.userId)
  assert.equal(readSalesTicket(token, 'b'.repeat(64), secret, now), null)
  assert.equal(readSalesTicket(token, state, 'different-secret-long-enough-for-tests', now), null)
  assert.equal(readSalesTicket(token, state, secret, now + 61000), null)
  assert.equal(readSalesTicket(token + '.extra', state, secret, now), null)
  const [body, signature] = token.split('.')
  const changed = Buffer.from(JSON.stringify({ ...user, name: 'Changed' })).toString('base64url')
  assert.equal(readSalesTicket(`${changed}.${signature}`, state, secret, now), null)
  assert.ok(body)
})
test('employee access checks reject tampering, old requests and missing configuration', () => {
  const raw = JSON.stringify(user), now = Date.now(), timestamp = String(now)
  const signed = accessSignature(raw, timestamp, secret)
  assert.equal(validAccessSignature(raw, timestamp, signed, secret, now), true)
  assert.equal(validAccessSignature(raw + ' ', timestamp, signed, secret, now), false)
  assert.equal(validAccessSignature(raw, timestamp, signed, secret, now + 61000), false)
  assert.equal(validAccessSignature(raw, timestamp, signed, '', now), false)
})
test('employee access is checked live and disabled employees fail closed', async t => {
  process.env.BIZDRIVE_SALES_BRIDGE_SECRET = secret
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json({ allowed: true, name: 'Current employee name' }))
  assert.equal((await approvedEmployee(user))?.name, 'Current employee name')
  fetchMock.mock.mockImplementation(async () => Response.json({ allowed: false }, { status: 403 }))
  assert.equal(await approvedEmployee(user), null)
  fetchMock.mock.mockImplementation(async () => Response.json({ error: 'Service unavailable' }, { status: 503 }))
  await assert.rejects(approvedEmployee(user), /ตรวจบัญชีพนักงาน/)
})
test('sales session accepts only employee-scoped tokens and each handoff is consumed once', async () => {
  process.env.JWT_SECRET = 'local-sales-cookie-secret-for-tests-2026'
  const token = await signEmployeeSession(user)
  assert.deepEqual(await decodeEmployeeSession(token), user)
  const old = await new SignJWT({ userId: 1, email: user.email, name: 'Legacy admin', role: 'admin' }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('1h').sign(new TextEncoder().encode(process.env.JWT_SECRET))
  assert.equal(await decodeEmployeeSession(old), null)
  const folder = await mkdtemp(join(tmpdir(), 'sales-auth-'))
  process.env.TIKTOK_TURSO_DATABASE_URL = `file:${join(folder, 'auth.db')}`
  delete process.env.TIKTOK_TURSO_AUTH_TOKEN
  try {
    const ticket = readSalesTicket(createSalesTicket(user, state, secret), state, secret)!
    await consumeSalesTicket(ticket)
    await assert.rejects(consumeSalesTicket(ticket), /ถูกใช้แล้ว/)
  } finally { await rm(folder, { recursive: true, force: true }) }
})
