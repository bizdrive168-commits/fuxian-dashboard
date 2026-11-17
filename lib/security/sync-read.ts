import { timingSafeEqual } from 'node:crypto'
import { requireSecret } from './secrets'

export function syncReadAccess(headers: Headers, configuredSecret: string | undefined): 401 | 503 | null {
  let secret: string
  try {
    secret = requireSecret('SYNC_SECRET', configuredSecret)
  } catch {
    return 503
  }
  const supplied = Buffer.from(headers.get('x-sync-secret') || '')
  const expected = Buffer.from(secret)
  return supplied.length === expected.length && timingSafeEqual(supplied, expected) ? null : 401
}
