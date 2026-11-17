# น้องฟ้าใส (LINE) → ส่งรูปรายงานจากกลุ่ม NCP ไปลง CRM อัตโนมัติ

อัปเดต 17 พ.ย. 2569 · ฝั่งรับ (เว็บ CRM) พร้อมแล้ว · ต้องแก้บอท `line-group-bot` (Railway) **บนเครื่องเก่า (MacBook Air)** เพราะโค้ดบอทอยู่ที่นั่น และ deploy บอทได้จากเครื่องเก่าที่เดียว

## ฝั่งรับ (เสร็จแล้ว)
- `POST https://fuxian-dashboard-delta.vercel.app/api/crm/ingest`
- Header `Authorization: Bearer <CRM_INGEST_SECRET>` · รหัสอยู่ใน `~/.config/fuxian-crm/ingest.env` บน Mac mini (ห้ามแปะในแชท/โค้ด)
- Body JSON: `{ "messageId": "<id ข้อความรูปใน LINE>", "groupId": "<groupId>", "senderName": "<ชื่อคนส่ง ถ้ามี>" }`
  เว็บดึงรูปจาก LINE เองด้วย token ของน้องฟ้าใส (ตั้งบน Vercel แล้ว) · ใช้เวลาประมาณ 4–10 วินาที
- ตอบกลับ JSON: `{ status, replyText, date, warnings }`
  - `saved` = บันทึกแล้ว (ถ้าส่งรูปวันเดิมซ้ำ จะแทนของเดิมทั้งวัน)
  - `rejected` = ตัวเลขในรูปไม่ลงตัว ยังไม่บันทึก
  - `summary` = เป็นรูปรายงานสรุปหลายวัน ไม่บันทึก
  - `ignored` = ไม่ใช่รูปรายงาน (`replyText` เป็น null ให้บอทเงียบ)
  - `error` = มีปัญหา
- ถ้า `replyText` ไม่ใช่ null ให้บอทตอบข้อความนั้นในกลุ่มด้วย replyToken (ไม่เสียโควตา)

## สิ่งที่ต้องแก้ในบอท (ที่ webhook รับ event จาก LINE)
เมื่อ `event.type === 'message'`, `event.message.type === 'image'` และ `event.source.groupId === CRM_NCP_GROUP_ID`:

```js
// Node.js
const res = await fetch(process.env.CRM_INGEST_URL, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.CRM_INGEST_SECRET}` },
  body: JSON.stringify({ messageId: event.message.id, groupId: event.source.groupId }),
  signal: AbortSignal.timeout(55000),
})
const out = await res.json().catch(() => ({}))
if (out.replyText) await client.replyMessage(event.replyToken, { type: 'text', text: out.replyText })
```

```python
# Python
import json, os, urllib.request
req = urllib.request.Request(os.environ['CRM_INGEST_URL'], method='POST',
    data=json.dumps({'messageId': event['message']['id'], 'groupId': event['source']['groupId']}).encode(),
    headers={'Content-Type': 'application/json', 'Authorization': 'Bearer ' + os.environ['CRM_INGEST_SECRET']})
try:
    out = json.loads(urllib.request.urlopen(req, timeout=55).read())
except urllib.error.HTTPError as e:
    out = json.loads(e.read() or b'{}')
if out.get('replyText'):
    reply(event['replyToken'], out['replyText'])
```

- ถ้ารูปมาหลายรูปพร้อมกัน (`imageSet`) ให้ส่งทีละรูป · replyToken ใช้ได้ครั้งเดียว ถ้าตอบไม่ทันให้ push ข้อความแทน
- ข้อความ text ในกลุ่ม NCP ไม่ต้องส่งมา
- **ตอบ 200 ให้ LINE ก่อน แล้วค่อยประมวลผล** (LINE รอ webhook ไม่นาน) ถ้าบอทเดิมทำแบบนี้อยู่แล้วก็ไม่ต้องแก้

## ตัวแปรที่ต้องตั้งบน Railway service `line-group-bot`
- `CRM_INGEST_URL=https://fuxian-dashboard-delta.vercel.app/api/crm/ingest`
- `CRM_INGEST_SECRET=` ค่าจาก `~/.config/fuxian-crm/ingest.env` บน Mac mini (AirDrop ไฟล์นี้ไปเครื่องเก่า หรือรัน `railway variable set CRM_INGEST_SECRET --stdin -s line-group-bot` แล้ววางค่า)
- `CRM_NCP_GROUP_ID=C53f25f9586f627e615355711f4988eec` (กลุ่ม "NCP & Fuxian ( CRM Dedicated )" · น้องฟ้าใสเข้ากลุ่มแล้ว 17 พ.ย. 69)

## ทดสอบหลังแก้
1. ✅ ดึงน้องฟ้าใสเข้ากลุ่ม NCP แล้ว (17 พ.ย. 69)
2. ส่งรูปรายงานรายวันรูปเดิมสักรูปในกลุ่ม → น้องฟ้าใสควรตอบ "✅ อัปเดตรายงาน … ลง CRM แล้ว" ภายในไม่กี่วินาที
3. เปิด https://fuxian-dashboard-delta.vercel.app/crm (ภาพรวม → ส่วนรายวัน) จะเห็นป้าย "น้องฟ้าใสลงจากรูป"

## ทดสอบฝั่งรับโดยไม่ต้องใช้บอท (บน Mac mini)
```bash
source ~/.config/fuxian-crm/ingest.env
curl -s -X POST "$CRM_INGEST_URL" -H "Authorization: Bearer $CRM_INGEST_SECRET" -H 'Content-Type: application/json' \
  -d "{\"imageBase64\":\"$(base64 -i รูปรายงาน.jpg)\",\"mimeType\":\"image/jpeg\"}"
```

- บอทมีตัวอ่านรูปอยู่แล้ว (log `[media] อ่าน image สำเร็จ`) ให้เพิ่มการส่งต่อในจุดเดียวกับที่รับ event รูป
