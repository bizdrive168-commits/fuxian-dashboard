import { test } from 'node:test'
import assert from 'node:assert/strict'
import { forecast, workdays, validateTarget, TARGET_ROW } from '../lib/crm/target'
import { InputError, type AgentDay } from '../lib/crm/model'

const row = (date: string, agent: string, sales: number): AgentDay => ({ date, agent, sales, orders: 1, calls: 10, answered: 5, missed: 5, talkSeconds: 600, note: '', source: 'image', revision: 0, updatedAt: null, actor: null })

test('workdays are Monday–Saturday (Nov 2026 has 25)', () => {
  const w = workdays('2026-11')
  assert.equal(w.length, 25)
  assert.ok(!w.includes('2026-11-01')) // Sunday
  assert.ok(w.includes('2026-11-30'))
})

test('run-rate forecast and required daily sales', () => {
  const rows = [row('2026-11-02', 'A', 10000), row('2026-11-03', 'A', 20000), row('2026-11-03', 'CENTER', 0)]
  const f = forecast(rows, ['2026-11-02', '2026-11-03'], '2026-11', '2026-11-03', 100000)
  assert.equal(f.sales, 30000)
  assert.equal(f.runRate, 15000)
  assert.equal(f.remainingDays, 23) // 4–30 Nov without Sundays
  assert.equal(f.projected, 30000 + 15000 * 23)
  assert.equal(f.achievement, 0.3)
  assert.equal(f.gap, 70000)
  assert.ok(Math.abs(f.needPerDay! - 70000 / 23) < 1e-9)
  assert.equal(f.complete, false)
})

test('per-agent forecast uses that agent\'s working days; no target gives nulls', () => {
  const rows = [row('2026-10-30', 'A', 5000), row('2026-10-31', 'B', 9000)]
  const f = forecast(rows, ['2026-10-30', '2026-10-31'], '2026-10', '2026-10-31', null, 'A')
  assert.equal(f.reportDays, 1)
  assert.equal(f.complete, true)
  assert.equal(f.projected, 5000)
  assert.equal(f.target, null)
  assert.equal(f.achievement, null)
})

test('validateTarget', () => {
  assert.deepEqual(validateTarget({ month: '2026-11', team: '250000', agents: { 'PL 18': '100000', 'PL 31': '' } }), { month: '2026-11', team: 250000, agents: { 'PL 18': 100000 }, expectedRevision: 0 })
  assert.throws(() => validateTarget({ month: '2026-13' }), InputError)
  assert.throws(() => validateTarget({ month: '2026-11', team: -5 }), InputError)
  assert.equal(TARGET_ROW.startsWith('#'), true)
})
