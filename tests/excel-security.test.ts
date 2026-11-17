import assert from 'node:assert/strict'
import test from 'node:test'
import { excelSerialDate, readExcel } from '../lib/security/excel'

test('converts Excel serial dates without the vulnerable xlsx parser', () => {
  assert.equal(excelSerialDate(46181), '2026-06-08')
})

test('rejects oversized and unsupported spreadsheet uploads', async () => {
  const unsupported = new File([new Uint8Array([1, 2, 3])], 'report.xls')
  await assert.rejects(readExcel(unsupported), /รองรับเฉพาะ/)

  const oversized = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'report.xlsx')
  await assert.rejects(readExcel(oversized), /10 MB/)
})
