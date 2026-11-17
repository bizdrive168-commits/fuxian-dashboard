-- ตารางรายงานรายวันของทีมเทเลเซลล์ (หน้า /crm) — เก็บรายงานที่กรอกบนเว็บ 1 แถวต่อ วัน + พนักงาน
-- รันครั้งเดียวด้วยบัญชีแอดมินใน Supabase → SQL Editor (โปรเจกต์ fuxian)
-- ข้อมูล ก.ย.–14 พ.ย. 2569 ที่อ่านจากรูปรายงานอยู่ในโค้ด (lib/crm/baseline.ts) ไม่ต้องนำเข้าตารางนี้
-- ตารางนี้ไม่มีข้อมูลส่วนตัวลูกค้า มีแค่ยอดรวมรายวันต่อพนักงาน
create table if not exists commerce.crm_agent_days (
  entry_date text not null,          -- YYYY-MM-DD
  agent      text not null,          -- เช่น 'PL 18' · 'CENTER' = ออเดอร์ที่ไม่ได้ผูกกับพนักงาน
  payload    text not null,          -- JSON: calls, answered, missed, talkSeconds, orders, sales, note
  revision   integer not null,
  updated_at text not null,
  actor      text not null,          -- ชื่อ (อีเมล) พนักงานที่บันทึก
  primary key (entry_date, agent)
);

grant select, insert, update on commerce.crm_agent_days to commerce_runtime;

-- ตรวจผล (ควรได้ 0 แถวในครั้งแรก)
select count(*) from commerce.crm_agent_days;

-- ── เพิ่ม 17 พ.ย. 2569 ── Supabase เปิด row-level security ให้ตารางใหม่อัตโนมัติ → บัญชีเว็บเขียนไม่ได้
-- ("new row violates row-level security policy") · อนุญาตเฉพาะ commerce_runtime อ่าน/เขียนตารางนี้
alter table commerce.crm_agent_days enable row level security;
drop policy if exists crm_agent_days_runtime on commerce.crm_agent_days;
create policy crm_agent_days_runtime on commerce.crm_agent_days
  for all to commerce_runtime using (true) with check (true);
