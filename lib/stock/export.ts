import {csvCell,reportKind,stockChannels,stockKindLabels,type StockReport} from './model'
export function stockCsv(reports:StockReport[],params:URLSearchParams){
 const id=params.get('id'),from=params.get('from')||'',to=params.get('to')||'9999',kind=params.get('kind'),channel=params.get('channel'),movements=params.get('mode')==='movements'
 const selected=reports.filter(r=>(!id||r.id===id)&&r.date>=from&&r.date<=to&&(!kind||reportKind(r)===kind)&&(!channel||r.movement?.channel===channel)&&(!movements||!!r.movement))
 const rows:unknown[][]=[['วันที่','เวลาบันทึก','ประเภท','ช่องทางขาย','ช่องทางอื่น','เลขอ้างอิง','แหล่งรับเข้า','ผู้บันทึก','อีเมลพนักงาน','สินค้า','หมวดหมู่','รับเข้า','ตัดออก','ยอดก่อน','คงเหลือ','หน่วย','สถานะ','ล็อต','วันที่ผลิต','วันหมดอายุ','หมายเหตุ','เลขรายการ']]
 for(const r of selected)for(const item of r.items){
  const line=r.movement?.lines.find(l=>l.productId===item.id)
  if(movements&&!line)continue
  rows.push([r.date,r.createdAt,stockKindLabels[reportKind(r)],r.movement?.channel?stockChannels[r.movement.channel]:'',r.movement?.channelDetail||'',r.movement?.reference||'',r.movement?.supplier||'',r.actor,r.actorEmail||'',item.name,item.category,line&&r.kind==='inbound'?line.quantity:0,line&&r.kind==='outbound'?line.quantity:0,line?.before??'',item.quantity,item.unit,item.status==='low'?'ใกล้หมด':'ปกติ',item.lot,item.manufactured,item.expires,r.note,r.id])
 }
 return '\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n')
}
