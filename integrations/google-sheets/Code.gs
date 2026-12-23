// BizDrive Daily Sales — fixed-sheet, signed, revision-aware write bridge.
var TARGET_SHEET = '1wa2Cz2-89jM5XdIVZneKGjG_VxrKsnTUBWGa-1oftP8';
var TARGET_MONTH = '2026-12';
var RETRY_URL = 'https://fuxian-dashboard-delta.vercel.app/api/daily-sales/sheet-sync';
var HEADERS = {
  Facebook: {2:'Ads spent',3:'Conversion value',5:'โอน',6:'COD',7:'Real sale',8:'จำนวนออเดอร์',11:'New Message',12:'Old Message',13:'All messages',17:''},
  Line: {6:'\u0e23\u0e27\u0e21',2:'โอนเงิน (บาท)',3:'COD (บาท)',4:'จำนวนออเดอร์'},
  Tiktok: {2:'Ads spent',3:'Conversion value',5:'จำนวนออเดอร์ Ads',6:'Real sale',8:'ยอดเข้าชมร้าน',9:'จำนวนออเดอร์',10:'CVR(ห้ามต่ำกว่า 7%)'},
  Shopee: {2:'Ads spent',3:'Conversion value',5:'จำนวนออเดอร์ Ads',6:'Real sale',7:'จำนวนออเดอร์',8:'จำนวนผู้เข้าชม'},
  Lazada: {2:'Ads spent',3:'Conversion value',5:'จำนวนออเดอร์ Ads',6:'Real sale',7:'จำนวนออเดอร์'},
  CRM: {2:'โทรรวม',3:'รับสาย',5:'ไม่รับสาย',7:'Talk Time',8:'Order',9:'Con%',10:'Size',12:'Total'},
  'CODรับจริง': {4:'ตีกลับ',5:'COD เข้าจริง (Goship)',8:'Tiktok',14:'Lazada',11:'Shopee'},
  'รวม': {2:'Facebook',3:'Line',4:'Tiktok',5:'Shopee',6:'Lazada',7:'CRM'}
};
function json_(value) { return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON); }
function mac_(text, secret) { return Utilities.computeHmacSha256Signature(text, secret, Utilities.Charset.UTF_8).map(function(b){ return ('0'+((b+256)%256).toString(16)).slice(-2); }).join(''); }
function same_(a,b) { if (typeof a!=='string'||typeof b!=='string'||a.length!==64||b.length!==64) return false; var diff=0; for(var i=0;i<64;i++) diff|=a.charCodeAt(i)^b.charCodeAt(i); return diff===0; }
function secret_() { var secret=PropertiesService.getScriptProperties().getProperty('SYNC_SECRET'); if(!secret||secret.length<32) throw Error('ยังไม่ได้ตั้งค่าการเชื่อมต่อชีต'); return secret; }
function doGet() { return json_({ok:true,service:'bizdrive-daily-sales-sheet-sync',version:1}); }
function doPost(e) {
  try {
    var envelope=JSON.parse(e.postData.contents||'{}'), timestamp=String(envelope.timestamp||''), payload=envelope.payload;
    if(typeof payload!=='string'||payload.length>64000||!/^\d{13}$/.test(timestamp)||Math.abs(Date.now()-Number(timestamp))>300000||!same_(envelope.signature,mac_('bizdrive-sheet-sync-v1\n'+timestamp+'\n'+payload,secret_()))) throw Error('ไม่อนุญาตให้เขียนข้อมูล');
    var job=JSON.parse(payload);
    if(job.kind==='health') { var book=SpreadsheetApp.openById(TARGET_SHEET); return json_({ok:true,spreadsheetId:TARGET_SHEET,title:book.getName()}); }
    var lock=LockService.getScriptLock();
    if(!lock.tryLock(5000)) throw Error('ชีตกำลังรับข้อมูลรายการอื่น ระบบจะลองส่งใหม่');
    try { return json_(writeJob_(job)); } finally { lock.releaseLock(); }
  } catch(error) { return json_({ok:false,error:String(error.message||error).slice(0,400)}); }
}
function writeJob_(job) {
  if(job.spreadsheetId!==TARGET_SHEET||job.month!==TARGET_MONTH) throw Error('เดือนนี้ยังไม่ได้ผูก Google Sheets กรุณาติดต่อผู้ดูแล');
  if(['entry','receipt','settings'].indexOf(job.kind)<0||!Number.isSafeInteger(job.revision)||job.revision<0||!Array.isArray(job.cells)||job.cells.length<1||job.cells.length>20) throw Error('รูปแบบรายการไม่ถูกต้อง');
  var date=String(job.data.date||''), day=Number(date.slice(-2)), channel=job.data.channel;
  var expectedKey=job.kind==='settings'?job.month:job.kind==='receipt'?date:date+':'+channel;
  if(job.key!==expectedKey||(job.kind!=='settings'&&(date.slice(0,7)!==TARGET_MONTH||!/^\d{4}-\d{2}-(0[1-9]|[12]\d|3[01])$/.test(date)))) throw Error('วันที่หรือช่องทางไม่ถูกต้อง');
  var props=PropertiesService.getScriptProperties(), revKey='REV:'+job.kind+':'+job.key, saved=props.getProperty(revKey);
  var result={ok:true,key:job.key,kind:job.kind,revision:job.revision,spreadsheetId:TARGET_SHEET};
  if(saved!==null&&Number(saved)>=job.revision) { result.revision=Number(saved); result.duplicate=true; return result; }
  var book=SpreadsheetApp.openById(TARGET_SHEET), tabs={}, prepared=[];
  job.cells.forEach(function(cell){
    var sheet=tabs[cell.sheet]||(tabs[cell.sheet]=book.getSheetByName(cell.sheet));
    if(!sheet||!HEADERS[cell.sheet]||!Object.prototype.hasOwnProperty.call(HEADERS[cell.sheet],cell.column)||!Number.isInteger(cell.row)||!Number.isInteger(cell.column)) throw Error('ตำแหน่งข้อมูลในชีตไม่ถูกต้อง');
    if(String(sheet.getRange(1,1).getValue())!=='Date'||String(sheet.getRange(1,cell.column).getValue())!==HEADERS[cell.sheet][cell.column]) throw Error('หัวคอลัมน์ '+cell.sheet+' เปลี่ยนไป กรุณาตรวจสอบ');
    if(job.kind==='settings') {
      if(cell.sheet!=='รวม'||!(cell.row===2&&cell.column>=2&&cell.column<=7||cell.row===4&&cell.column===2)) throw Error('ตำแหน่งเป้าขายไม่ถูกต้อง');
    } else if(cell.sheet==='รวม') {
      if(job.kind!=='entry'||channel!=='CRM'||cell.row!==day+4||cell.column!==7||cell.value!=='=CRM!L'+(day+1)||!cell.formula) throw Error('สูตรรวมไม่ถูกต้อง');
      if(Number(sheet.getRange(cell.row,1).getValue())!==day) throw Error('แถววันที่ในชีตรวมเปลี่ยนไป');
    } else {
      if(cell.row!==day+1||cell.row<2||cell.row>32||Number(sheet.getRange(cell.row,1).getValue())!==day) throw Error('แถววันที่ในชีตเปลี่ยนไป');
      if(cell.sheet!==(job.kind==='receipt'?'CODรับจริง':channel)) throw Error('ช่องทางไม่ตรงกับข้อมูล');
    }
    if(cell.formula) {
      var allowed=cell.sheet==='Facebook'&&cell.column===7&&cell.value==='=SUM(E'+cell.row+':F'+cell.row+')'||cell.sheet==='Line'&&cell.column===6&&cell.value==='=SUM(B'+cell.row+':C'+cell.row+')'||cell.sheet==='Tiktok'&&cell.column===10&&cell.value==='=IFERROR(I'+cell.row+'/H'+cell.row+',"")'||cell.sheet==='CRM'&&cell.column===9&&cell.value==='=IFERROR(H'+cell.row+'/C'+cell.row+',"")'||cell.sheet==='รวม'&&channel==='CRM';
      if(!allowed) throw Error('ไม่อนุญาตให้แก้สูตรนี้');
    } else if(cell.value!==null&&typeof cell.value==='number') {
      if(!Number.isFinite(cell.value)||cell.value<0||cell.value>10000000000) throw Error('ตัวเลขไม่ถูกต้อง');
    } else if(cell.value!==null&&typeof cell.value!=='string') throw Error('ค่าข้อมูลไม่ถูกต้อง');
    if(typeof cell.value==='string'&&!cell.formula&&!(cell.sheet==='Facebook'&&cell.column===17||cell.sheet==='รวม'&&cell.row===4&&cell.column===2)) throw Error('ชนิดข้อมูลไม่ถูกต้อง');
    if(cell.totalTiktok) {
      var gmvPay=sheet.getRange(cell.row,9).getValue();
      if(gmvPay!==''&&typeof gmvPay!=='number') throw Error('กรุณาตรวจยอด GMV Pay ในชีต');
      if(cell.value===null) prepared.push({range:sheet.getRange(cell.row,9),value:null});
      else {
        if(Number(cell.value)<Number(gmvPay||0)) throw Error('ยอดรับ TikTok รวมต่ำกว่า GMV Pay เดิม กรุณาตรวจยอดแยกในชีต');
        cell.value=Number(cell.value)-Number(gmvPay||0);
      }
    }
    prepared.push({range:sheet.getRange(cell.row,cell.column),value:cell.value,formula:cell.formula});
  });
  prepared.forEach(function(cell){
    if(cell.formula) cell.range.setFormula(cell.value);
    else if(cell.value===null||cell.value==='') cell.range.clearContent();
    else if(typeof cell.value==='string') cell.range.setRichTextValue(SpreadsheetApp.newRichTextValue().setText(cell.value).build());
    else cell.range.setValue(cell.value);
  });
  SpreadsheetApp.flush();
  prepared.forEach(function(cell){
    var actual=cell.formula?cell.range.getFormula():cell.range.getValue();
    if(cell.formula?actual!==cell.value:cell.value===null?actual!=='':typeof cell.value==='number'?typeof actual!=='number'||Math.abs(actual-cell.value)>0.000001:actual!==cell.value) throw Error('ตรวจยืนยันข้อมูลในชีตไม่สำเร็จ ระบบจะส่งซ้ำ');
  });
  if(job.kind!=='settings') {
    var noteCell=book.getSheetByName(job.kind==='receipt'?'CODรับจริง':channel).getRange(day+1,2), marker='\n\n[BizDrive Daily Sales]\n';
    var original=noteCell.getNote().split(marker)[0];
    noteCell.setNote(original+marker+'ผู้บันทึก: '+String(job.actor||'')+'\n'+new Date().toISOString()+'\n'+String(job.data.note||''));
  }
  props.setProperty(revKey,String(job.revision));
  return result;
}
function setupBridge() {
  secret_();
  var sheet=SpreadsheetApp.openById(TARGET_SHEET);
  if(!sheet.getSheetByName('Facebook')||!sheet.getSheetByName('รวม')) throw Error('ไม่พบโครงสร้างชีต');
  if(!ScriptApp.getProjectTriggers().some(function(t){return t.getHandlerFunction()==='retryPending';})) ScriptApp.newTrigger('retryPending').timeBased().everyMinutes(5).create();
  console.log('เชื่อมต่อชีตและเปิดการส่งซ้ำอัตโนมัติแล้ว: '+sheet.getName());
}
function retryPending() {
  var raw='retry', timestamp=String(Date.now());
  var signature=mac_('bizdrive-sheet-cron-v1\n'+timestamp+'\n'+raw,secret_());
  var response=UrlFetchApp.fetch(RETRY_URL,{method:'post',payload:raw,headers:{'x-sheet-timestamp':timestamp,'x-sheet-signature':signature},muteHttpExceptions:true});
  if(response.getResponseCode()!==200) console.log('รอส่งข้อมูลอีกครั้ง: '+response.getResponseCode());
}
