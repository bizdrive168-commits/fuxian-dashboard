import {createClient as createLibsqlClient, type InStatement} from '@libsql/client'
import {Pool,type PoolClient} from 'pg'
import {commerceUrl,getCommercePool} from './pool'
export type StorageRow=Record<string,any>
type Statement=string|{sql:string,args?:any[]}
export type StorageResult={rows:StorageRow[],rowsAffected:number}
export interface StorageTransaction{execute(statement:Statement):Promise<StorageResult>;commit():Promise<void>;close():void|Promise<void>}
export interface StorageClient{execute(statement:Statement):Promise<StorageResult>;batch(statements:Statement[],mode?:string):Promise<unknown>;transaction(mode?:string):Promise<StorageTransaction>;close():void|Promise<void>}
export function dialect(sqlite:string,postgres:string){return commerceUrl()?postgres:sqlite}
// Convert parameter markers outside SQL string literals; SQL comes only from source.
export function parameters(text:string){let quoted=false,index=0,result='';for(let i=0;i<text.length;i++){const ch=text[i];if(ch==="'"){if(quoted&&text[i+1]==="'"){result+="''";i++;continue}quoted=!quoted}result+=ch==='?'&&!quoted?'$'+(++index):ch}return result}
export function createStorageClient():StorageClient{
 if(!commerceUrl()){
  const db=createLibsqlClient({url:process.env.TIKTOK_TURSO_DATABASE_URL!,authToken:process.env.TIKTOK_TURSO_AUTH_TOKEN})
  return {execute:s=>db.execute(s as InStatement),batch:(s,m)=>db.batch(s as InStatement[],m==='read'?'read':'write'),transaction:async m=>db.transaction(m==='read'?'read':'write'),close:()=>db.close()}
 }
 // ใช้ pool กลางตัวเดียวกับทั้งแอป (ดู pool.ts) — แยก pool ต่อ store ทำให้ instance เดียวถือได้ถึง 9 connection
 const pool=getCommercePool()
 async function execute(db:Pool|PoolClient,s:Statement){const text=typeof s==='string'?s:s.sql;const r=await db.query(parameters(text),typeof s==='string'?[]:s.args||[]);return {rows:r.rows,rowsAffected:r.rowCount||0}}
 return {
  execute:s=>execute(pool,s),
  async batch(statements){const c=await pool.connect();try{await c.query('BEGIN');for(const s of statements)await execute(c,s);await c.query('COMMIT')}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}},
  async transaction(){
   const c=await pool.connect();let done=false
   try{await c.query('BEGIN');await c.query("SELECT pg_advisory_xact_lock(hashtext(current_schema()||':commerce_write'))")}catch(e){try{await c.query('ROLLBACK')}finally{c.release()}throw e}
   return {execute:s=>execute(c,s),async commit(){await c.query('COMMIT');done=true},async close(){try{if(!done)await c.query('ROLLBACK')}finally{c.release()}}}
  },
  close:()=>{} // pool กลางอยู่ตลอดอายุ instance ห้ามปิดตาม client ใดตัวหนึ่ง
 }
}
