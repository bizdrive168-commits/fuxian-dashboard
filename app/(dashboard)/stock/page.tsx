'use client'
import { useEffect, useState, useRef } from 'react'
import Link from 'next/link'
import { Package, ClipboardCheck, History, Download, Search, AlertTriangle, ArrowLeft, Plus, X, Camera, Check, RefreshCw, Warehouse, Leaf } from 'lucide-react'
import { reportKind, stockKindLabels, stockChannels, type StockItem, type StockReport } from '@/lib/stock/model'
import './stock.css'
const dateText = (date: string) => new Date(date + 'T12:00:00+07:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', calendar: 'gregory' })
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date())
export default function StockPage() {
  const [reports, setReports] = useState<StockReport[]>([])
  const [user, setUser] = useState<{ name: string; email: string } | null>(null)
  const [tab, setTab] = useState('stock')
  const [category, setCategory] = useState('ทั้งหมด')
  const [query, setQuery] = useState('')
  const [lowOnly, setLowOnly] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [draft, setDraft] = useState<StockItem[] | null>(null)
  const [baseId, setBaseId] = useState('')
  const [reportDate, setReportDate] = useState(today)
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [selected, setSelected] = useState<StockReport | null>(null)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const photoId = useRef('')
  async function load() {
    setLoading(true); setError('')
    try {
      const res = await fetch('/api/stock', { cache: 'no-store' }); const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setReports(data.reports); setUser(data.user)
    } catch (e) { setError(e instanceof Error ? e.message : 'โหลดไม่สำเร็จ') }
    finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [])
  const latest = reports[0]
  const visibleReport = selected || latest
  const items = visibleReport?.items || []
  const low = (latest?.items || []).filter(i => i.status === 'low')
  const filtered = items.filter(i => (category === 'ทั้งหมด' || i.category === category) && (!lowOnly || i.status === 'low') && i.name.toLowerCase().includes(query.toLowerCase()))
  const history = reports.filter(r => (!from || r.date >= from) && (!to || r.date <= to))
  function startCount() { window.location.assign('https://bizdrive-attendance.vercel.app/stock') }
  function update(id: string, patch: Partial<StockItem>) { setDraft(prev => prev?.map(i => i.id === id ? { ...i, ...patch } : i) || null) }
  async function upload(fileData?: File) {
    if (!fileData) return
    if (!['image/jpeg','image/png','image/webp'].includes(fileData.type) || fileData.size > 600 * 1024) { setError('เลือกรูป JPG, PNG หรือ WebP ขนาดไม่เกิน 600 KB'); return }
    const reader = new FileReader()
    const id = photoId.current
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        const scale = Math.min(1, 480 / Math.max(img.width, img.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(img.width * scale))
        canvas.height = Math.max(1, Math.round(img.height * scale))
        const context = canvas.getContext('2d')
        if (!context) { setError('ประมวลผลรูปไม่ได้ กรุณาลองใหม่'); return }
        context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height)
        context.drawImage(img, 0, 0, canvas.width, canvas.height)
        const image = canvas.toDataURL('image/jpeg', .8)
        if (image.length > 220000) { setError('รูปมีรายละเอียดมากเกินไป กรุณาเลือกรูปขนาดเล็กลง'); return }
        update(id, { image })
      }
      img.onerror = () => setError('อ่านรูปไม่ได้ กรุณาเลือกรูปใหม่')
      img.src = String(reader.result)
    }
    reader.onerror = () => setError('อ่านไฟล์ไม่สำเร็จ กรุณาลองใหม่')
    reader.readAsDataURL(fileData)
  }
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (!draft) return
    setSaving(true); setError('')
    try {
      const res = await fetch('/api/stock', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ date: reportDate, note, items: draft, baseId }) })
      const data = await res.json(); if (!res.ok) throw new Error(data.error)
      setReports(prev => [data.report, ...prev]); setDraft(null); setTab('stock'); setSelected(null); setSuccess('บันทึกยอดตรวจนับเรียบร้อยแล้ว')
    } catch (e) { setError(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ') }
    finally { setSaving(false) }
  }
  function photo(i: StockItem, editable = false) {
    return <div className={'stock-photo ' + (editable ? 'editable' : '')}>{i.image ? <img src={i.image} alt={i.name} /> : <span><Package size={25}/><small>ยังไม่มีรูป</small></span>}{editable && <button type="button" aria-label={'เพิ่มรูป ' + i.name} onClick={() => { photoId.current = i.id; file.current?.click() }}><Camera size={15}/></button>}</div>
  }
  return <div className="stock-app">
    <aside className="stock-sidebar"><Link href="/dashboard" className="stock-brand"><span>福仙</span><div>ฟู่เซียน<small>WAREHOUSE</small></div></Link><div className="stock-side-label">พื้นที่ทำงาน</div><Link className="stock-side-link" href="/dashboard"><ArrowLeft size={18}/> แดชบอร์ดยอดขาย</Link><button className={tab === 'stock' ? 'active' : ''} onClick={() => { setTab('stock'); setSelected(null) }}><Package size={19}/> สต็อกคงเหลือ</button><button className={tab === 'count' ? 'active' : ''} onClick={startCount} disabled={!latest}><ClipboardCheck size={19}/> ลงตรวจนับสต็อก</button><button className={tab === 'history' ? 'active' : ''} onClick={() => setTab('history')}><History size={19}/> ประวัติการตรวจนับ</button><div className="stock-side-bottom"><Warehouse size={24}/><strong>คลังสำนักงานใหญ่</strong><span>ฟู่เซียน · ระบบจัดการสต็อก</span></div></aside>
    <div className="stock-workspace"><header className="stock-top"><span>คลังสินค้า <span className="stock-slash">/</span> <b>{tab === 'history' ? 'ประวัติการตรวจนับ' : tab === 'count' ? 'ลงตรวจนับ' : 'สต็อกคงเหลือ'}</b></span><div className="stock-user"><span className="stock-avatar">{user ? user.name?.slice(0,1) || 'พ' : 'ค'}</span>{user ? user.name || user.email : <Link href="https://bizdrive-attendance.vercel.app/stock">ระบบพนักงาน BizDrive</Link>}</div></header>
    <main className="stock-main"><div className="stock-heading"><div><div className="stock-eyebrow"><span/> FUXIAN INVENTORY</div><h1>{tab === 'history' ? 'ประวัติการตรวจนับ' : tab === 'count' ? 'ลงตรวจนับสต็อก' : 'สต็อกคงเหลือ'}</h1><p>คลังสำนักงานใหญ่ <span>•</span> {latest ? `ข้อมูลล่าสุด ณ ${dateText(latest.date)}` : 'กำลังโหลดข้อมูลสต็อก'}</p></div><div className="stock-actions"><button className="stock-btn" onClick={() => void load()} disabled={loading || saving}><RefreshCw size={16} className={loading ? 'stock-spin' : ''}/> รีเฟรช</button><a className="stock-btn" href="/api/stock/export"><Download size={16}/> ดาวน์โหลดประวัติ</a><button className="stock-btn primary" onClick={startCount} disabled={!latest || saving}><Plus size={17}/> ลงตรวจนับ</button></div></div>
    {error && <div className="stock-message error" role="alert">{error}</div>}{success && <div className="stock-message success" role="status"><Check size={18}/>{success}</div>}
    <div className="stock-mobile-nav"><button onClick={() => setTab('stock')}>สต็อก</button><button onClick={startCount} disabled={!latest}>ตรวจนับ</button><button onClick={() => setTab('history')}>ประวัติ</button><Link href="/dashboard">แดชบอร์ด</Link></div>
    {loading && !latest ? <div className="stock-empty">กำลังโหลดข้อมูล…</div> : !latest ? <div className="stock-empty">ยังโหลดข้อมูลไม่ได้ <button className="stock-btn" onClick={() => void load()}>ลองใหม่</button></div> : <>
    <section className="stock-stats"><div><span className="stock-stat-icon"><Package size={23}/></span><p>รายการสินค้าทั้งหมด<strong>{latest.items.length}<small>รายการ</small></strong></p></div><div><span className="stock-stat-icon good"><Check size={23}/></span><p>สต็อกปกติ<strong>{latest.items.length - low.length}<small>รายการ</small></strong></p></div><div><span className="stock-stat-icon warn"><AlertTriangle size={23}/></span><p>ใกล้หมด / ต้องติดตาม<strong>{low.length}<small>รายการ</small></strong></p></div><div><span className="stock-stat-icon"><ClipboardCheck size={23}/></span><p>อัปเดตล่าสุด<strong className="stock-stat-date">{dateText(latest.date)}</strong></p></div></section>
    {tab === 'stock' && <>
      {low.length > 0 && <div className="stock-warning"><AlertTriangle size={20}/><div><strong>มี {low.length} รายการที่ต้องติดตาม</strong><p>{low.map(i => i.name).join(' · ')}</p></div><button onClick={() => { setLowOnly(!lowOnly); setCategory('ทั้งหมด') }}>{lowOnly ? 'ดูทั้งหมด' : 'ดูรายการ'} →</button></div>}
      {selected && <div className="stock-message success">กำลังดูรายงานวันที่ {dateText(selected.date)} โดย {selected.actor}<button onClick={() => setSelected(null)}>กลับยอดล่าสุด <X size={15}/></button></div>}
      <section className="stock-panel"><div className="stock-panel-head"><div><h2>รายการสินค้า <small>{filtered.length} รายการ</small></h2><p>ยอดคงเหลือแยกตามสินค้าและหน่วยนับ</p></div><a className="stock-btn" href={'/api/stock/export?id=' + encodeURIComponent(visibleReport.id)}><Download size={16}/> ดาวน์โหลดรายงานนี้</a></div><div className="stock-filters"><div className="stock-chips">{['ทั้งหมด','ผลิตภัณฑ์','ของพรีเมียม'].map(c => <button key={c} className={category === c ? 'selected' : ''} onClick={() => setCategory(c)}>{c}</button>)}</div><label className="stock-search"><Search size={17}/><input placeholder="ค้นหาชื่อสินค้า…" aria-label="ค้นหาสินค้า" value={query} onChange={e => setQuery(e.target.value)}/></label><label className="stock-low-check"><input type="checkbox" checked={lowOnly} onChange={e => setLowOnly(e.target.checked)}/> เฉพาะใกล้หมด</label></div>
      <div className="stock-table-wrap"><table className="stock-table"><thead><tr><th>สินค้า</th><th>หมวดหมู่</th><th>คงเหลือ</th><th>สถานะ</th><th>ล็อต / วันหมดอายุ</th></tr></thead><tbody>{filtered.map(i => <tr key={i.id}><td><div className="stock-product">{photo(i)}<div><strong>{i.name}</strong><small>FX-{i.id.toUpperCase()}</small></div></div></td><td><span className="stock-category">{i.category}</span></td><td><strong className={i.status === 'low' ? 'stock-qty low' : 'stock-qty'}>{i.quantity.toLocaleString()}</strong> <span className="stock-unit">{i.unit}</span></td><td><span className={'stock-badge ' + i.status}><i/>{i.status === 'low' ? 'ใกล้หมด' : 'ปกติ'}</span></td><td>{i.lot ? <div className="stock-lot"><b>Lot.{i.lot}</b><span>ผลิต {dateText(i.manufactured)}</span><span>หมดอายุ {dateText(i.expires)}</span></div> : <span className="stock-muted">—</span>}</td></tr>)}</tbody></table>{!filtered.length && <div className="stock-empty">ไม่พบสินค้าที่ตรงกับการค้นหา</div>}</div></section><p className="stock-footnote"><Leaf size={15}/> สถานะตามรายงานคลัง พนักงานปรับได้ตอนตรวจนับ · หน่วยน้องโคลดี้และนาฬิการอยืนยัน · วันที่กระเทียมแสดงตามข้อมูลต้นฉบับ</p>
    </>}
    {tab === 'count' && (draft ? <form onSubmit={save} className="stock-panel"><div className="stock-panel-head"><div><h2>บันทึกยอดตรวจนับใหม่</h2><p>ใส่ยอดคงเหลือจริงของทั้ง 15 รายการ พร้อมตรวจสถานะก่อนบันทึก</p></div><span className="stock-badge ok">คลังสำนักงานใหญ่</span></div>{!user && <div className="stock-message error">กรุณา <Link href="https://bizdrive-attendance.vercel.app/stock">ระบบพนักงาน BizDrive</Link> เพื่อบันทึกข้อมูล</div>}<div className="stock-form-meta"><label>วันที่ตรวจนับ<input required type="date" min={latest.date} max={today()} value={reportDate} onChange={e => setReportDate(e.target.value)}/></label><label className="stock-note">หมายเหตุ<input maxLength={1000} placeholder="เช่น ตรวจนับรอบเย็น / สินค้ารอเข้า" value={note} onChange={e => setNote(e.target.value)}/></label></div><input type="file" accept="image/jpeg,image/png,image/webp" ref={file} hidden onChange={e => { void upload(e.target.files?.[0]); e.target.value = '' }}/><div className="stock-table-wrap"><table className="stock-table stock-count-table"><thead><tr><th>สินค้า / รูป</th><th>ยอดเดิม</th><th>ยอดตรวจนับจริง</th><th>ผลต่าง</th><th>สถานะ</th></tr></thead><tbody>{draft.map(i => { const before = latest.items.find(p => p.id === i.id)?.quantity || 0; const diff = i.quantity - before; return <tr key={i.id}><td><div className="stock-product">{photo(i,true)}<div><strong>{i.name}</strong><small>{i.category}</small></div></div></td><td>{before.toLocaleString()} {i.unit}</td><td><input aria-label={'ยอดตรวจนับ ' + i.name} className="stock-count-input" required type="number" min="0" max="100000000" step="1" value={Number.isNaN(i.quantity) ? '' : i.quantity} onChange={e => update(i.id, { quantity: e.target.value === '' ? NaN : Number(e.target.value) })}/> <span className="stock-unit">{i.unit}</span></td><td className={diff < 0 ? 'stock-diff-minus' : diff > 0 ? 'stock-diff-plus' : 'stock-muted'}>{Number.isNaN(diff) ? '—' : diff > 0 ? '+' + diff.toLocaleString() : diff.toLocaleString()}</td><td><select aria-label={'สถานะ ' + i.name} value={i.status} onChange={e => update(i.id, { status: e.target.value as StockItem['status'] })}><option value="ok">🟢 ปกติ</option><option value="low">🔴 ใกล้หมด</option></select></td></tr> })}</tbody></table></div><div className="stock-save-bar"><p>ผู้บันทึก: {user?.name || user?.email || 'ยังไม่ได้เข้าสู่ระบบ'}<small>รูป JPG / PNG / WebP ไม่เกิน 600 KB ต่อรูป</small></p><button type="button" className="stock-btn" disabled={saving} onClick={() => setTab('stock')}>กลับ</button><button className="stock-btn primary" type="submit" disabled={saving || !user}><ClipboardCheck size={18}/>{saving ? 'กำลังบันทึก…' : 'บันทึกยอดตรวจนับ'}</button></div></form> : <button className="stock-btn primary" onClick={startCount}>เริ่มตรวจนับ</button>)}
    {tab === 'history' && <section className="stock-panel"><div className="stock-panel-head"><div><h2>ประวัติสต็อก <small>{history.length} ครั้ง</small></h2><p>เก็บยอดแยกทุกครั้ง พร้อมผู้บันทึกและเวลา</p></div><a className="stock-btn" href={`/api/stock/export?from=${from}&to=${to}`}><Download size={16}/> ดาวน์โหลดตามช่วงวันที่</a></div><div className="stock-form-meta"><label>ตั้งแต่วันที่<input type="date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)}/></label><label>ถึงวันที่<input type="date" min={from || undefined} value={to} onChange={e => setTo(e.target.value)}/></label><button className="stock-btn" onClick={() => { setFrom(''); setTo('') }}>ล้างตัวกรอง</button></div><div className="stock-table-wrap"><table className="stock-table"><thead><tr><th>วันที่ / ประเภท</th><th>ผู้บันทึก / เวลา</th><th>หมายเหตุ</th><th>รายการ</th><th>รายงาน</th></tr></thead><tbody>{history.map(r => <tr key={r.id}><td><strong>{dateText(r.date)}</strong><small className="stock-block-muted">{stockKindLabels[reportKind(r)]}</small>{r.id === latest.id && <small className="stock-latest">ล่าสุด</small>}</td><td>{r.actor}<small className="stock-block-muted">{r.id.startsWith('opening-') ? 'ยอดตั้งต้นจากรายงาน' : new Date(r.createdAt).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', calendar: 'gregory' })}</small></td><td className="stock-history-note">{r.movement && <><strong>{r.movement.channel ? stockChannels[r.movement.channel] : r.movement.supplier} {r.movement.channelDetail}</strong><br/>{r.movement.reference}<br/></>}{r.note || '—'}</td><td>{r.items.length} รายการ</td><td><div className="stock-row-actions"><button onClick={() => { setSelected(r); setTab('stock'); setLowOnly(false); setCategory('ทั้งหมด'); setQuery('') }}>ดูรายงาน</button><a aria-label={'ดาวน์โหลด ' + r.date} href={'/api/stock/export?id=' + encodeURIComponent(r.id)}><Download size={17}/></a></div></td></tr>)}</tbody></table>{history.length === 0 && <div className="stock-empty">ไม่พบประวัติในช่วงวันที่นี้</div>}</div></section>}
    </>}
    <footer className="stock-footer"><span>福仙 <b>ฟู่เซียน</b> · ดูแลสุขภาพ ดูแลทุกการจัดเก็บ</span><span>สำนักงานใหญ่ · Fuxian Warehouse</span></footer></main></div></div>
}
