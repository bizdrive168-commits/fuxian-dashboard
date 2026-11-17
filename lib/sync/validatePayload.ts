const SUPPORTED_TYPES = new Set([
  'cancellations',
  'fb_ads',
  'daily_metrics',
  'orders',
  'products',
  'campaigns',
])

const ARRAY_TYPES = new Set([
  'daily_metrics',
  'orders',
  'products',
  'campaigns',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isValidDate(value: unknown): boolean {
  if (typeof value !== 'string' && typeof value !== 'number') return false
  return !Number.isNaN(new Date(value).getTime())
}

export function validateSyncPayload(type: unknown, data: unknown, platform: unknown): string | null {
  if (typeof type !== 'string' || !SUPPORTED_TYPES.has(type)) {
    return `Unsupported sync type: ${String(type)}`
  }
  if (typeof platform !== 'string' || !/^[a-z0-9_-]{1,32}$/i.test(platform)) {
    return 'platform must contain only letters, numbers, underscores, or hyphens'
  }
  if (type === 'cancellations') {
    return isRecord(data) ? null : 'cancellations data must be an object'
  }
  if (type === 'fb_ads') {
    return isRecord(data) ? null : 'fb_ads data must be an object'
  }
  if (ARRAY_TYPES.has(type) && !Array.isArray(data)) {
    return `${type} data must be an array`
  }
  if (!Array.isArray(data) || !data.every(isRecord)) {
    return `${type} records must be objects`
  }
  if (type === 'daily_metrics' && data.some((row) => !isValidDate(row.date))) {
    return 'daily_metrics contains an invalid date'
  }
  if (type === 'orders') {
    if (data.some((row) => row.order_sn == null && row.orderId == null && row.id == null)) {
      return 'orders contains a record without an order id'
    }
    if (data.some((row) => !isValidDate(row.create_time))) {
      return 'orders contains an invalid create_time'
    }
    if (data.some((row) => {
      const items = row.items ?? row.item_list ?? []
      return !Array.isArray(items) || !items.every(isRecord)
    })) {
      return 'orders contains an invalid items list'
    }
  }
  if (type === 'products' && data.some((row) => row.item_id == null && row.itemId == null)) {
    return 'products contains a record without an item id'
  }
  if (type === 'campaigns' && data.some((row) =>
    row.campaignid == null && row.campaign_id == null && row.id == null
  )) {
    return 'campaigns contains a record without a campaign id'
  }
  return null
}
