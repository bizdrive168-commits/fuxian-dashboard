import {test} from 'node:test'
import assert from 'node:assert/strict'
import ExcelJS from 'exceljs'
import {seedReport,validateMovement,type StockReport} from '../lib/stock/model'
import {buildStockReport,stockFilters} from '../lib/stock/reporting'
import {stockWorkbook} from '../lib/stock/workbook'
import {stockReportTables} from '../lib/stock/report-tables'
const reports:StockReport[]=[structuredClone(seedReport)]
function movement(id:string,day:string,kind:'inbound'|'outbound',purpose:'receive'|'return'|'sale'|'agent',quantity:number,channel:'shopee'|'lazada'|'',orders?:number){
 const latest=reports[0],before=latest.items[0].quantity,after=before+(kind==='inbound'?quantity:-quantity)
 const r:StockReport={...structuredClone(latest),id,date:day,createdAt:day+'T10:00:00Z',kind,actor:'QA',actorEmail:'qa@example.invalid',note:'',items:latest.items.map((i,n)=>({...i,quantity:n===0?after:i.quantity})),movement:{purpose,channel,channelDetail:'',shop:channel==='shopee'?'shopee_fx':'',recipient:'ผู้รับทดสอบ',supplier:kind==='inbound'?'โรงงาน':'',reference:id,requestId:id,orderCount:orders,lines:[{productId:'multioil',quantity,before,after}]}}
 reports.unshift(r)
}
movement('receive','2026-10-15','inbound','receive',20,'')
movement('sale-1','2026-10-15','outbound','sale',5,'shopee',2)
movement('sale-2','2026-10-16','outbound','sale',3,'lazada')
movement('return','2026-10-16','inbound','return',2,'')
movement('agent','2026-10-17','outbound','agent',4,'')
const count:StockReport={...structuredClone(reports[0]),id:'count',date:'2026-10-18',createdAt:'2026-10-18T10:00:00Z',kind:'count',movement:undefined,items:reports[0].items.map((i,n)=>({...i,quantity:n===0?562:i.quantity}))};reports.unshift(count)
const filtered=(q:string)=>buildStockReport(reports,stockFilters(new URLSearchParams(q)))
test('balance reconciles receipts, returns, issue purposes and stocktake adjustments',()=>{
 const d=filtered('month=2026-10'),r=d.stock[0]
 assert.equal(r.opening,555);assert.equal(r.receive,20);assert.equal(r.returned,2);assert.equal(r.sale,8);assert.equal(r.agent,4);assert.equal(r.adjustment,-3);assert.equal(r.closing,562)
 assert.equal(r.opening+r.receive+r.returned-r.sale-r.agent+r.adjustment,r.closing)
 assert.equal(d.monthly[0].closing,562)
 assert.equal(d.coverageStart,'2026-10-14')
 assert.equal(filtered('from=2026-10-16&to=2026-10-17').stock[0].opening,570)
 assert.equal(filtered('from=2026-10-16&to=2026-10-17').stock[0].closing,565)
})
test('channel and actor filters do not misrepresent the actual warehouse balance',()=>{
 const data=filtered('month=2026-10&channel=shopee&product=multioil')
 assert.equal(data.stock[0].closing,562);assert.equal(data.ledger.length,1);assert.equal(data.ledger[0].reference,'sale-1');assert.equal(data.daily[0].channels.shopee,5)
 assert.equal(filtered('month=2026-10&actor=not-an-actor').ledger.length,0)
 assert.equal(filtered('month=2026-10&actor=not-an-actor').stock[0].closing,562)
 assert.equal(filtered('month=2026-09').stock.length,0)
 assert.equal(filtered('month=2026-10&shop=shopee_fx').documents,1)
})
test('order counts use document counts once and surface missing legacy counts',()=>{
 const data=filtered('month=2026-10')
 assert.equal(data.orders.find(r=>r.date==='2026-10-15')?.total,2)
 assert.equal(data.orders.find(r=>r.date==='2026-10-16')?.unknown,1)
 assert.equal(data.orders.find(r=>r.date==='2026-10-16')?.total,0)
 assert.equal(filtered('month=2026-10&product=garlic').orders.length,0)
})
test('filters validate dates and report tables remain rectangular',()=>{
 for(const query of ['month=2026-13','from=2026-02-31','from=2026-10-20&to=2026-10-01','from=2020-01-01&to=2026-10-01'])assert.throws(()=>stockFilters(new URLSearchParams(query)))
 for(const table of Object.values(stockReportTables(filtered('month=2026-10'))))for(const row of table.rows)assert.equal(row.length,table.headers.length)
})
test('seven-tab Excel has filterable frozen headers, cached totals and blank count inputs',async()=>{
 const {buffer}=await stockWorkbook(reports,new URLSearchParams('month=2026-10&channel=shopee'))
 const wb=new ExcelJS.Workbook();await wb.xlsx.load(buffer as any)
 assert.deepEqual(wb.worksheets.map(s=>s.name),['Stock','index','สรุปเบิกจ่ายประจำเดือน','Dailyจำนวนออเดอร์','สรุปรายเดือน','เลขLot.','ใบนับสต็อก'])
 assert.equal(wb.getWorksheet('Stock')?.getCell('O6').result,562)
 assert.equal(wb.getWorksheet('Stock')?.getCell('G6').result,22)
 assert.equal(wb.getWorksheet('index')?.rowCount,6)
 assert.equal(wb.getWorksheet('index')?.getCell('B6').value,'sale-1')
 assert.equal(wb.getWorksheet('ใบนับสต็อก')?.getCell('F6').value,null)
 assert.equal(wb.getWorksheet('Stock')?.views[0].state,'frozen')
 assert.ok(wb.getWorksheet('Stock')?.autoFilter)
})
test('movement metadata validates purpose, shop alignment and document order counts',()=>{
 const input={action:'outbound',date:'2026-10-14',baseId:'opening',requestId:'00000000-0000-4000-8000-000000000000',reference:'doc',channel:'shopee',shop:'shopee_fx',purpose:'sale',orderCount:12,recipient:'ลูกค้า',lines:[{productId:'multioil',quantity:5}]}
 assert.equal(validateMovement(input).orderCount,12)
 assert.throws(()=>validateMovement({...input,shop:'tiktok_health'}))
 assert.throws(()=>validateMovement({...input,orderCount:1.5}))
 assert.throws(()=>validateMovement({...input,purpose:'return'}))
 assert.equal(validateMovement({...input,purpose:'agent',channel:'',shop:'',orderCount:undefined}).purpose,'agent')
})
