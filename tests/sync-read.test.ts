import assert from 'node:assert/strict'
import test from 'node:test'
import { syncReadAccess } from '../lib/security/sync-read'

const secret = 's'.repeat(40)
test('snapshot machine reads reject absent, wrong and prefix credentials', () => {
  for (const supplied of ['', 'x'.repeat(40), secret + 'x', secret.slice(1)]) {
    assert.equal(syncReadAccess(new Headers({ 'x-sync-secret': supplied }), secret), 401)
  }
})
test('snapshot machine reads fail closed without a strong configured secret', () => {
  for (const configured of [undefined, '', 'short']) {
    assert.equal(syncReadAccess(new Headers({ 'x-sync-secret': secret }), configured), 503)
  }
})
test('snapshot machine reads accept only the configured secret', () => {
  assert.equal(syncReadAccess(new Headers({ 'x-sync-secret': secret }), secret), null)
})
