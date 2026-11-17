export function requireSecret(name: string, value: string | undefined, minimumLength = 32): string {
  if (!value || value.length < minimumLength) {
    throw new Error(`${name} must be configured with at least ${minimumLength} characters`)
  }
  return value
}
