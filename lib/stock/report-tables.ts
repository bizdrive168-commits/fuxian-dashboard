import {stockChannels,stockKindLabels,stockPurposes} from './model'
import type {StockReportData} from './reporting'
export function stockReportTables(data:StockReportData){
 const channels=Object.keys(stockChannels),labels=Object.values(stockChannels)
 return {
  stock:{title:'Stock · ยกมา–รับ–จ่าย–คงเหลือ',headers:['รหัสสินค้า','รายการสินค้า','หน่วย','ยอดยกมา','รับเข้า','รับคืน','รวมรับ','จ่ายโรงงาน','จ่ายขาย','จ่ายตัวแทน','จ่ายส่งเสริม','ตัดชำรุด','รวมจ่าย','ปรับตรวจนับ','คงเหลือสำนักงานใหญ่','เลข Lot.','วันหมดอายุ'],rows:data.stock.map(r=>[r.code,r.name,r.unit,r.opening,r.receive,r.returned,r.receive+r.returned,r.factory,r.sale,r.agent,r.promotion,r.damaged,r.factory+r.sale+r.agent+r.promotion+r.damaged,r.adjustment,r.closing,r.lot,r.expires])},
  index:{title:'index · ทะเบียนรับ–จ่าย',headers:['วันที่','เลขเอกสาร','ประเภท','รหัสสินค้า','รายการสินค้า','หน่วย','รับเข้า','รับคืน','รวมรับ','จ่ายโรงงาน','จ่ายขาย','จ่ายตัวแทน','จ่ายส่งเสริม','ตัดชำรุด','รวมจ่าย','ปรับตรวจนับ','ยอดก่อน','คงเหลือ','ชื่อผู้รับ','ช่องทาง','ร้านย่อย','หมายเหตุ','ผู้บันทึกข้อมูล'],rows:data.ledger.map(r=>[r.date,r.reference,r.purpose?stockPurposes[r.purpose as keyof typeof stockPurposes]:stockKindLabels[r.kind as keyof typeof stockKindLabels],r.code,r.name,r.unit,r.receive,r.returned,r.receive+r.returned,r.factory,r.sale,r.agent,r.promotion,r.damaged,r.factory+r.sale+r.agent+r.promotion+r.damaged,r.adjustment,r.before,r.after,r.recipient,r.channel,r.shop,r.note,r.actor])},
  daily:{title:'สรุปเบิกจ่ายประจำเดือน · รายวัน',headers:['วันที่','รหัสสินค้า','รายการสินค้า','หน่วย',...labels,'จ่ายตัวแทน','จ่ายส่งเสริม','จ่ายโรงงาน','ตัดชำรุด','รวมจ่าย'],rows:data.daily.map(r=>[r.date,r.code,r.name,r.unit,...channels.map(c=>r.channels[c]||0),r.agent,r.promotion,r.factory,r.damaged,r.total])},
  orders:{title:'Dailyจำนวนออเดอร์',headers:['วันที่',...labels,'รวมออเดอร์ที่ระบุ','เอกสารไม่ระบุจำนวน'],rows:data.orders.map(r=>[r.date,...channels.map(c=>r.channels[c]||0),r.total,r.unknown])},
  monthly:{title:'สรุปรายเดือน',headers:['เดือน','รหัสสินค้า','รายการสินค้า','หน่วย','ยอดยกมา','รับเข้า','รับคืน','จ่ายโรงงาน','จ่ายขาย','จ่ายตัวแทน','จ่ายส่งเสริม','ตัดชำรุด','รวมจ่าย','ปรับตรวจนับ','คงเหลือ'],rows:data.monthly.map(r=>[r.month,r.code,r.name,r.unit,r.opening,r.receive,r.returned,r.factory,r.sale,r.agent,r.promotion,r.damaged,r.factory+r.sale+r.agent+r.promotion+r.damaged,r.adjustment,r.closing])},
  lots:{title:'เลขLot. · ล็อตตามทะเบียนปัจจุบัน',headers:['รหัสสินค้า','รายการสินค้า','เลข Lot.','วันที่ผลิต','วันหมดอายุ','คงเหลือสำนักงานใหญ่','หน่วย'],rows:data.stock.filter(r=>r.lot).map(r=>[r.code,r.name,r.lot,r.manufactured,r.expires,r.closing,r.unit])}
 }
}
export type StockReportView=keyof ReturnType<typeof stockReportTables>
