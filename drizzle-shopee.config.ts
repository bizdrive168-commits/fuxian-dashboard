// @ts-ignore
import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  schema: './lib/shopee/db/schema.ts',
  out: './lib/shopee/db/migrations',
  dialect: 'turso',
  dbCredentials: {
    url: process.env.TIKTOK_TURSO_DATABASE_URL!,
    authToken: process.env.TIKTOK_TURSO_AUTH_TOKEN,
  },
})
