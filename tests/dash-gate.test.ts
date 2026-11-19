import test from 'node:test'
import assert from 'node:assert/strict'
import { dashToken, needsDashLogin, passcodeOk, safeNext } from '../lib/dash-gate'

test('ไม่ตั้งรหัส = ไม่ล็อกหน้าไหนเลย', () => {
  delete process.env.DASHBOARD_PASSCODE
  assert.equal(needsDashLogin('/dashboard', undefined), false)
  assert.equal(passcodeOk(''), false)
})

test('ตั้งรหัสแล้ว หน้าเว็บต้องมีคุกกี้ที่ถูก', () => {
  process.env.DASHBOARD_PASSCODE = 'secret-1'
  for (const path of ['/', '/dashboard', '/targets', '/crm', '/stockroom']) assert.equal(needsDashLogin(path, undefined), true, path)
  assert.equal(needsDashLogin('/dashboard', 'wrong'), true)
  assert.equal(needsDashLogin('/dashboard', dashToken('secret-1')), false)
  assert.equal(needsDashLogin('/dashboard', dashToken('old-code')), true)   // เปลี่ยนรหัส = คุกกี้เก่าใช้ไม่ได้
})

test('/api, หน้าใส่รหัส และหน้าที่ใช้บัญชีพนักงาน ไม่ถูกล็อก', () => {
  process.env.DASHBOARD_PASSCODE = 'secret-1'
  for (const path of ['/api/targets', '/api/crm', '/api/sync/push', '/login', '/daily-sales', '/daily-sales/x', '/stock', '/stock/in'])
    assert.equal(needsDashLogin(path, undefined), false, path)
})

test('ตรวจรหัส และปลายทางหลังล็อกอินอยู่ในเว็บนี้เท่านั้น', () => {
  process.env.DASHBOARD_PASSCODE = 'secret-1'
  assert.equal(passcodeOk('secret-1'), true); assert.equal(passcodeOk('secret-2'), false); assert.equal(passcodeOk(''), false)
  assert.equal(safeNext('/targets?m=11'), '/targets?m=11')
  for (const bad of ['https://evil.example', '//evil.example', '/login', '', null]) assert.equal(safeNext(bad), '/dashboard')
})
