import 'server-only'
import {getSession} from '@/lib/tiktok/auth'
import {verifyStockRead} from './employee-bridge'
export async function canReadStock(request:Request){
 if(verifyStockRead(request,process.env.BIZDRIVE_STOCK_BRIDGE_SECRET||''))return true
 return Boolean(await getSession())
}
