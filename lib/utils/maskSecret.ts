export function maskSecret(value: string | null | undefined, visibleChars = 4): string {
  if (!value) return ''
  if (value.length <= visibleChars) return '****'
  return value.slice(0, visibleChars) + '****' + value.slice(-2)
}

export function encryptSimple(value: string): string {
  return Buffer.from(value).toString('base64')
}

export function decryptSimple(value: string): string {
  return Buffer.from(value, 'base64').toString('utf-8')
}

export const encryptValue = encryptSimple
export const decryptValue = decryptSimple
