import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db/prisma'

const DEFAULT_USER_ID = 1

export async function GET() {
  const settings = await prisma.settings.findFirst({ where: { userId: DEFAULT_USER_ID } })
  return Response.json({ settings })
}

export async function POST(req: NextRequest) {
  const body = await req.json()
  const existing = await prisma.settings.findFirst({ where: { userId: DEFAULT_USER_ID } })
  const settings = existing
    ? await prisma.settings.update({ where: { id: existing.id }, data: { ...body, userId: DEFAULT_USER_ID } })
    : await prisma.settings.create({ data: { ...body, userId: DEFAULT_USER_ID } })
  return Response.json({ settings })
}
