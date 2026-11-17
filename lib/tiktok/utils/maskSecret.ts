export function maskSecret(secret: string | null | undefined): string {
  if (!secret) return ''
  if (secret.length <= 8) return '••••••••'
  return secret.substring(0, 4) + '••••••••' + secret.substring(secret.length - 4)
}

export function encryptValue(value: string): string {
  // Simple base64 encoding — replace with proper AES in production
  return Buffer.from(value).toString('base64')
}

export function decryptValue(encrypted: string): string {
  try {
    return Buffer.from(encrypted, 'base64').toString('utf8')
  } catch {
    return ''
  }
}
