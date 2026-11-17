import {Pool,type PoolConfig} from 'pg'
import {readFileSync} from 'node:fs'
import {attachDatabasePool} from '@vercel/functions'
export function commerceUrl(){return process.env.COMMERCE_DATABASE_URL}
export function poolConfig(connectionString=commerceUrl()):PoolConfig{
 if(!connectionString)throw Error('Commerce PostgreSQL connection is not configured')
 const url=new URL(connectionString)
 for(const key of ['sslmode','sslrootcert','sslcert','sslkey'])url.searchParams.delete(key)
 return {connectionString:url.toString(),max:3,allowExitOnIdle:true,connectionTimeoutMillis:10000,idleTimeoutMillis:5000,ssl:{rejectUnauthorized:true,ca:readFileSync(process.cwd()+'/certs/supabase-ca.crt','utf8')}}
}
export function createCommercePool(){
 const options=new URL(commerceUrl()!).searchParams.get('options')||''
 const schema=/(?:^|\s)search_path=([a-z][a-z0-9_]*)/.exec(options)?.[1]||'commerce'
 return new Pool({...poolConfig(),onConnect:async client=>{await client.query("SELECT set_config('search_path',$1,false),set_config('extra_float_digits','3',false)",[schema])}})
}
// ฐาน Supabase โหมด session รับ client รวมได้แค่ 15 ตัวต่อบัญชี (เจอ EMAXCONNSESSION ทั้งแดชบอร์ดล่ม 3 พ.ย. 69)
// → ทั้งแอปใช้ pool เดียวต่อ instance (storage.ts ก็ใช้ตัวนี้) และผูกกับ Vercel ให้ปิด connection ว่างก่อน instance ถูกพัก
//   ไม่งั้น instance ที่ถูกแช่แข็งถือ connection ค้างไว้จนช่องเต็ม
let pool:Pool|undefined
export function getCommercePool(){
 if(!pool){pool=createCommercePool();if(process.env.VERCEL)attachDatabasePool(pool)}
 return pool
}
