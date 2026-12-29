import test from 'node:test'
import assert from 'node:assert/strict'
import { CRM_COGS_PCT, crmLeft } from '../lib/crm/profit'

test('CRM cost is 75% of sales and the rest is what is left', () => {
  assert.equal(CRM_COGS_PCT, 75)
  assert.deepEqual(crmLeft(10000), { sales: 10000, cogs: 7500, left: 2500 })
  assert.deepEqual(crmLeft(0), { sales: 0, cogs: 0, left: 0 })
})
