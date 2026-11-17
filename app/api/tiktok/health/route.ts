import {NextResponse} from 'next/server'
import {sql} from 'drizzle-orm'
import {getDb} from '@/lib/tiktok/db'
export async function GET(){try{await getDb().execute(sql`SELECT id FROM campaigns LIMIT 0`);return NextResponse.json({ok:true})}catch{return NextResponse.json({ok:false},{status:503})}}
