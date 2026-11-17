#!/bin/bash
# ย้ายทุกระบบไปชื่อใหม่ fuxian-dashboard-delta.vercel.app (เตรียมไว้ 10 พ.ย. 69 · ใช้ครั้งเดียว)
# รันเองในเทอร์มินัล:  bash ~/Fahsai/fuxian/scripts/move-to-fuxian-domain.sh
# ลำดับ: แดชบอร์ด → ย้ายชื่อ pearl มาตัวใหม่ → แอปลงเวลา (ล็อกอินพนักงาน+สต็อก) → หน้ารวมระบบ auto-run-content
set -euo pipefail
CFG=(--global-config "$HOME/.vercel-bizdrive" --scope fs-s-projects3)
ROOT="$HOME/Fahsai"
NEW=https://fuxian-dashboard-delta.vercel.app
ok(){ printf '  ✅ %s\n' "$1"; }
bad(){ printf '  ❌ %s\n' "$1" >&2; exit 1; }
code(){ curl -s -o /dev/null -w '%{http_code}' "$@"; }

deploy(){ # $1 = โฟลเดอร์ · คืนค่า URL ของรอบที่ขึ้น (ข้อความผิดพลาดออก stderr ให้เห็นบนจอ)
  local out; out=$(cd "$ROOT/$1" && vercel --prod --yes "${CFG[@]}" 2>&1) || { echo "$out" | tail -20 >&2; bad "ขึ้นเว็บ $1 ไม่ผ่าน"; }
  echo "$out" | grep -oE 'https://[a-z0-9-]+-fs-s-projects3\.vercel\.app' | tail -1 || true
}

echo "1/4 ขึ้นแดชบอร์ดตัวใหม่..."
DASH=$(deploy fuxian); [ -n "$DASH" ] || bad "หา URL แดชบอร์ดรอบใหม่ไม่เจอ"; ok "$DASH"
sleep 5
[ "$(code "$NEW/dashboard")" = 200 ] && ok "ชื่อใหม่ /dashboard 200" || bad "ชื่อใหม่ /dashboard ไม่ใช่ 200"
[ "$(code -X POST "$NEW/api/sync/push" -H 'x-sync-secret: WRONG')" = 401 ] && ok "บอทซิงก์ยังปลอดภัย (รหัสผิด=401)" || bad "push รหัสผิดไม่ได้ 401 — ดูด่วน"
[ "$(code https://shopee-dashboard-delta.vercel.app/dashboard)" = 308 ] && ok "ชื่อเก่า delta พาไปชื่อใหม่ (308)" || bad "ชื่อเก่า delta ไม่พาไปชื่อใหม่"

echo "2/4 ย้ายชื่อ pearl มาตัวใหม่ (ชีต Daily Ads ยังยิงชื่อนี้อยู่)..."
(cd "$ROOT/fuxian" && vercel alias set "$DASH" shopee-dashboard-pearl.vercel.app "${CFG[@]}" >/dev/null 2>&1) || bad "ย้ายชื่อ pearl ไม่ผ่าน"
sleep 3
[ "$(code https://shopee-dashboard-pearl.vercel.app/dashboard)" = 308 ] && ok "pearl พาไปชื่อใหม่ (308)" || bad "pearl ไม่พาไปชื่อใหม่"

echo "3/4 ขึ้นแอปลงเวลา (ล็อกอินพนักงาน + สต็อก ชี้ชื่อใหม่)..."
ATT=$(deploy bizdrive-attendance-vercel); ok "${ATT:-ขึ้นแล้ว}"
sleep 5
[ "$(code "$NEW/api/employee-auth/start")" = 307 ] && ok "ปุ่มล็อกอินพนักงานส่งต่อได้" || bad "ปุ่มล็อกอินพนักงานผิดปกติ"

echo "4/4 ขึ้นหน้ารวมระบบ auto-run-content..."
ARC=$(deploy sites/auto-run-content); ok "${ARC:-ขึ้นแล้ว}"

echo
echo "เสร็จ ✅  เหลือแก้บรรทัดเดียวในสคริปต์ Google Sheet (บัญชี fuxianoffice) แล้วก็ลบชื่อเก่าได้"
