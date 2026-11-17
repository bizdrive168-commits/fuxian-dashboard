import {movementPurpose,reportKind,stockProductCodes,stockChannels,stockShops,type StockReport,type StockItem,type StockChannel} from './model'
export type StockFilters={from:string;to:string;product:string;category:string;channel:string;purpose:string;kind:string;actor:string;search:string;shop:string}
export function stockFilters(params:URLSearchParams):StockFilters{
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok'}).format(Date.now()),month=params.get('month')||''
 if(month&&!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('เดือนไม่ถูกต้อง')
 const start=month?month+'-01':'',end=month?new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).toISOString().slice(0,10):today
 const from=params.get('from')||start,to=params.get('to')||end
 for(const date of [from,to].filter(Boolean))if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)throw Error('วันที่ไม่ถูกต้อง')
 if(from&&from>to)throw Error('วันเริ่มต้องไม่หลังวันสิ้นสุด')
 if(from&&(Date.parse(to)-Date.parse(from))/86400000>366)throw Error('กรุณาเลือกช่วงไม่เกิน 366 วัน')
 const get=(key:string)=>{const value=params.get(key)||'';if(value.length>254)throw Error('ตัวกรองยาวเกินกำหนด');return value.trim()}
 return {from,to,product:get('product'),category:get('category'),channel:get('channel'),purpose:get('purpose'),kind:get('kind'),actor:get('actor'),search:get('search'),shop:get('shop')}
}
export function buildStockReport(reports:StockReport[],filters:StockFilters){
 // Stable sort retains database order for snapshots with identical timestamps.
 const ordered=[...reports].reverse().sort((a,b)=>a.date.localeCompare(b.date)||a.createdAt.localeCompare(b.createdAt))
 const first=ordered[0],coverageStart=first?.date||''
 const matchItem=(i:StockItem)=>(!filters.product||i.id===filters.product)&&(!filters.category||i.category===filters.category)
 const period=(r:StockReport)=>r.date>=(filters.from||'')&&r.date<=filters.to
 const matchReport=(r:StockReport)=>period(r)&&(!filters.channel||r.movement?.channel===filters.channel)&&(!filters.shop||r.movement?.shop===filters.shop)&&(!filters.purpose||r.movement&&movementPurpose(r)===filters.purpose)&&(!filters.kind||reportKind(r)===filters.kind)&&(!filters.actor||(r.actorEmail||r.actor)===filters.actor)&&(!filters.search||[r.note,r.actor,r.movement?.reference,r.movement?.recipient,r.movement?.supplier,r.movement?.channelDetail,...r.items.filter(i=>matchItem(i)&&(!r.movement||r.movement.lines.some(l=>l.productId===i.id))).map(i=>i.name)].join(' ').toLowerCase().includes(filters.search.toLowerCase()))
 const channelLabel=(r:StockReport)=>r.movement?.channel?stockChannels[r.movement.channel]+(r.movement.channelDetail?' · '+r.movement.channelDetail:''):''
 const ledger:{id:string;date:string;code:string;productId:string;name:string;unit:string;kind:string;purpose:string;channel:string;shop:string;reference:string;recipient:string;actor:string;actorEmail:string;note:string;receive:number;returned:number;sale:number;agent:number;promotion:number;factory:number;damaged:number;adjustment:number;before:number;after:number}[]=[]
 for(let index=0;index<ordered.length;index++){
  const r=ordered[index];if(!matchReport(r))continue
  for(const item of r.items.filter(matchItem)){
   const line=r.movement?.lines.find(l=>l.productId===item.id);if(r.movement&&!line)continue
   const before=line?.before??ordered[index-1]?.items.find(i=>i.id===item.id)?.quantity??item.quantity,kind=reportKind(r),purpose=r.movement?movementPurpose(r):'',quantity=line?.quantity||0
   ledger.push({id:r.id,date:r.date,code:stockProductCodes[item.id]||item.id,productId:item.id,name:item.name,unit:item.unit,kind,purpose,channel:channelLabel(r),shop:r.movement?.shop?stockShops[r.movement.shop]?.label||r.movement.shop:'',reference:r.movement?.reference||'',recipient:r.movement?.recipient||r.movement?.supplier||'',actor:r.actor,actorEmail:r.actorEmail||'',note:r.note,receive:purpose==='receive'?quantity:0,returned:purpose==='return'?quantity:0,sale:purpose==='sale'?quantity:0,agent:purpose==='agent'?quantity:0,promotion:purpose==='promotion'?quantity:0,factory:purpose==='factory'?quantity:0,damaged:purpose==='damaged'?quantity:0,adjustment:kind==='count'?item.quantity-before:0,before,after:item.quantity})
  }
 }
 function balance(from:string,to:string){
  const closing=[...ordered].reverse().find(r=>r.date<=to),prior=[...ordered].reverse().find(r=>r.date<from),opening=prior||first
  if(!closing||!opening||opening.date>to)return []
  return closing.items.filter(matchItem).map(item=>{
   const row={productId:item.id,code:stockProductCodes[item.id]||item.id,name:item.name,unit:item.unit,category:item.category,opening:opening.items.find(i=>i.id===item.id)?.quantity||0,receive:0,returned:0,sale:0,agent:0,promotion:0,factory:0,damaged:0,adjustment:0,closing:item.quantity,lot:item.lot,manufactured:item.manufactured,expires:item.expires,status:item.status}
   for(let n=0;n<ordered.length;n++){
    const r=ordered[n];if(r.id===opening.id||r.date<from||r.date>to)continue
    const l=r.movement?.lines.find(line=>line.productId===item.id)
    if(l){const p=movementPurpose(r);row[p==='return'?'returned':p]+=l.quantity}
    else if(reportKind(r)==='count'){const value=r.items.find(i=>i.id===item.id)?.quantity,previous=ordered[n-1]?.items.find(i=>i.id===item.id)?.quantity;if(value!=null&&previous!=null)row.adjustment+=value-previous}
   }
   return row
  })
 }
 const stock=balance(filters.from||coverageStart,filters.to)
 const dailyMap=new Map<string,{date:string;code:string;name:string;unit:string;channels:Record<string,number>;agent:number;promotion:number;factory:number;damaged:number;total:number}>()
 for(const l of ledger)if(l.kind==='outbound'){
  const key=l.date+'|'+l.productId,row=dailyMap.get(key)||{date:l.date,code:l.code,name:l.name,unit:l.unit,channels:{},agent:0,promotion:0,factory:0,damaged:0,total:0}
  if(l.sale){const r=ordered.find(r=>r.id===l.id);const channel=r?.movement?.channel||'other';row.channels[channel]=(row.channels[channel]||0)+l.sale}
  row.agent+=l.agent;row.promotion+=l.promotion;row.factory+=l.factory;row.damaged+=l.damaged;row.total+=l.sale+l.agent+l.promotion+l.factory+l.damaged;dailyMap.set(key,row)
 }
 const orderMap=new Map<string,{date:string;channels:Record<string,number>;total:number;unknown:number}>()
 for(const r of ordered.filter(matchReport))if(r.kind==='outbound'&&movementPurpose(r)==='sale'&&r.movement?.lines.some(l=>r.items.some(i=>i.id===l.productId&&matchItem(i)))){
  const row=orderMap.get(r.date)||{date:r.date,channels:{},total:0,unknown:0},count=r.movement.orderCount
  if(count==null)row.unknown++;else {const channel=r.movement.channel||'other';row.channels[channel]=(row.channels[channel]||0)+count;row.total+=count}
  orderMap.set(r.date,row)
 }
 const months=new Set(ordered.filter(period).map(r=>r.date.slice(0,7)))
 if(filters.from){const start=filters.from.slice(0,7),end=filters.to.slice(0,7);for(let m=start;m<=end;){months.add(m);const date=new Date(m+'-01T00:00:00Z');date.setUTCMonth(date.getUTCMonth()+1);m=date.toISOString().slice(0,7)}}
 const monthly=[...months].sort().flatMap(month=>balance(filters.from&&filters.from>month+'-01'?filters.from:month+'-01',filters.to<month+'-31'?filters.to:month+'-31').map(row=>({month,...row})))
 return {filters,coverageStart,coverageNote:coverageStart?`ข้อมูลในเว็บเริ่ม ${coverageStart} · รายงานใช้รายการที่บันทึกในเว็บ ไม่รวมประวัติในชีทต้นแบบก่อนหน้านั้น`:'ยังไม่มีข้อมูล',balanceNote:'ยอดยกมาและคงเหลือเป็นยอดคลังสำนักงานใหญ่จริงตามช่วงวันและสินค้า ตัวกรองช่องทาง ประเภท ผู้บันทึก และค้นหาใช้กับทะเบียนและสรุปเบิกเท่านั้น',stock,ledger:ledger.reverse(),daily:[...dailyMap.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.code.localeCompare(b.code)),orders:[...orderMap.values()].sort((a,b)=>a.date.localeCompare(b.date)),monthly,documents:new Set(ledger.map(l=>l.id)).size}
}
export type StockReportData=ReturnType<typeof buildStockReport>
