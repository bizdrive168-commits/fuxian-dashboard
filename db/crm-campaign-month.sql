-- ยอดขายตามแคมเปญ (หน้า /crm) — อ่านจากรูป "สรุปยอดขายตามแคมเปญ" ในกลุ่ม LINE NCP · 1 แถวต่อ เดือน + แคมเปญ
-- เป็นยอดสะสมตั้งแต่ต้นเดือน: รูปใหม่ของเดือนเดิมแทนของเดิม · แคมเปญที่หายจากรูปใหม่ = active 0 (บัญชีเว็บไม่มีสิทธิ์ DELETE)
-- รันครั้งเดียวด้วยบัญชีแอดมิน · ไม่มีข้อมูลส่วนตัวลูกค้า
create table if not exists commerce.crm_campaign_month (
  month       text not null,                -- YYYY-MM (ค.ศ.)
  campaign    text not null,                -- ชื่อตามที่เห็นในรูป เช่น '2.ซื้อซ้ำในNC'
  total       bigint not null,              -- บาท
  grand_total bigint,                       -- Grand Total ที่พิมพ์ในรูป (null = อ่านไม่ได้)
  position    integer not null,             -- ลำดับแถวในรูป
  active      integer not null default 1,
  message_id  text,                         -- id ข้อความรูปใน LINE กันบันทึกซ้ำ
  updated_at  text not null,
  actor       text not null,
  primary key (month, campaign)
);

grant select, insert, update on commerce.crm_campaign_month to commerce_runtime;

alter table commerce.crm_campaign_month enable row level security;
drop policy if exists crm_campaign_month_runtime on commerce.crm_campaign_month;
create policy crm_campaign_month_runtime on commerce.crm_campaign_month
  for all to commerce_runtime using (true) with check (true);
