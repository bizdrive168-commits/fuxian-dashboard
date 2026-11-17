-- ยอดขายรายวันจากระบบออเดอร์ (fuxian-orders) ให้แดชบอร์ดอ่าน — หน้าเป้ายอดขาย /targets
-- รันครั้งเดียวด้วยบัญชีแอดมินใน Supabase → SQL Editor (โปรเจกต์ fuxian)
--
-- ทำไมเป็น view: แดชบอร์ด (role commerce_runtime) ไม่มีสิทธิ์อ่าน oms_orders ซึ่งมีชื่อ/เบอร์/ที่อยู่ลูกค้า
-- view นี้มีแค่ยอดรวมรายวัน ไม่มีข้อมูลส่วนตัว และรันด้วยสิทธิ์เจ้าของ view แดชบอร์ดจึงเห็นแค่ตัวเลขรวม
create or replace view commerce.dashboard_oms_daily_sales as
select tenant,
       (ordered_at at time zone 'Asia/Bangkok')::date as day,
       platform,
       status,
       count(*)::int                         as orders,
       coalesce(sum(grand_total), 0)::float8 as total
from commerce.oms_orders
where ordered_at is not null
group by 1, 2, 3, 4;

grant select on commerce.dashboard_oms_daily_sales to commerce_runtime;

-- ตรวจผล (ควรเห็นยอด facebook / line รายวัน)
select day, platform, sum(orders) as orders, round(sum(total)) as total
from commerce.dashboard_oms_daily_sales
where tenant = 'fuxian' and platform in ('facebook', 'line') and status not in ('draft', 'cancelled')
group by 1, 2 order by 1 desc, 2 limit 20;
