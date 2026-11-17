import assert from 'node:assert/strict'
import test from 'node:test'
import { requireSecret } from '../lib/security/secrets'

test('security secrets fail closed when missing or weak', () => {
  assert.throws(() => requireSecret('TEST_SECRET', undefined), /must be configured/)
  assert.throws(() => requireSecret('TEST_SECRET', 'change-this-secret'), /must be configured/)
})

test('security secrets accept a random-looking 32+ character value', () => {
  const value = 'wH4f8tX2zQ7mL9cR5pN3vK6sB1yD0aE7'
  assert.equal(requireSecret('TEST_SECRET', value), value)
})
