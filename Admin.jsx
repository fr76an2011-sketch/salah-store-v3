import { useEffect, useState } from 'react'
import { rpc } from './db'
import Form from './Form'
const KINDS = {
  category: ['الأقسام', [['name', 'اسم القسم'], ['image', 'الأيقونة', 'image']]],
  brand: ['الماركات', [['name', 'اسم الماركة'], ['image', 'الشعار', 'image']]],
  banner: ['البنرات', [['name', 'عنوان البنر'], ['image', 'الصورة', 'image']]],
  coupon: ['الكوبونات', [['name', 'الكود'], ['value', 'نسبة الخصم %', 'number']]],
  prize: ['جوائز العجلة', [['name', 'الجائزة'], ['value', 'وزن الظهور (مثلاً 70 و 30)', 'number']]],
}
export default function Admin({ store, pin, role }) {
  const admin = role === 'admin'
  const [tab, setTab] = useState('banner')
  const [edit, setEdit] = useState(null)
  const [coupons, setCoupons] = useState([])
  const [msg, setMsg] = useState('')
  const loadCoupons = () => rpc('list_coupons', { p_pin: pin }).then(setCoupons).catch(e => setMsg(e.message))
  useEffect(() => { loadCoupons() }, [])
  const list = tab === 'coupon' ? coupons : store.items.filter(i => i.kind === tab)
  const refresh = () => Promise.all([store.load(), loadCoupons()])
  const save = async row => {
    await rpc('save_row', { p_pin: pin, p_table: 'items', p: { ...row, value: +row.value || 0 } }); await refresh()
  }
  const move = async (i, d) => {
    const a = [...list]; [a[i], a[i + d]] = [a[i + d], a[i]]
    try { for (const [sort, row] of a.entries()) await save({ ...row, sort }) } catch (e) { setMsg(e.message) }
  }
  const general = [['ticker', 'الشريط المتحرك'], ['wheel_on', 'تشغيل عجلة الحظ', 'checkbox'], ['plays', 'عدد المحاولات لكل زبون', 'number'],
    ...(admin ? [['name', 'اسم المتجر'], ['logo', 'الشعار', 'image'], ['color', 'اللون الرئيسي', 'color'], ['accent', 'لون العروض', 'color'], ['whatsapp', 'واتساب (مثال 9647XXXXXXXXX)', 'tel']] : [])]
  const tabs = Object.keys(KINDS).filter(k => admin || !['category', 'brand'].includes(k))
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">{[...tabs, 'general', ...(admin ? ['pins'] : [])].map(k =>
        <button key={k} className={`btn text-sm ${tab === k ? '!bg-sun' : ''}`} onClick={() => { setTab(k); setEdit(null); setMsg('') }}>{KINDS[k]?.[0] ?? (k === 'pins' ? 'الرموز' : 'الإعدادات العامة')}</button>)}</div>
      {msg && <p role="alert" className="text-price">{msg}</p>}
      {tab === 'general' ? <Form key="g" pin={pin} fields={general} initial={store.settings} onSave={async v => {
          await rpc('save_settings', { p_pin: pin, p: v }); await store.load(); setMsg('تم الحفظ') }} />
      : tab === 'pins' ? <Form key="p" fields={[['a', 'رمز المدير الجديد (اتركه فارغاً بلا تغيير)', 'password'], ['w', 'رمز العامل الجديد', 'password']]} initial={{}}
          onSave={async v => { await rpc('set_pins', { p_pin: pin, p_admin: v.a || '', p_worker: v.w || '' }); setMsg('تم الحفظ. اخرج وادخل بالرمز الجديد') }} />
      : edit ? <Form key={edit.id || 'new'} pin={pin} fields={KINDS[tab][1]} initial={edit} onSave={save} onClose={() => setEdit(null)}
          onDelete={edit.id && (async () => { await rpc('delete_row', { p_pin: pin, p_table: 'items', p_id: edit.id }); await refresh() })} />
      : <>
        <button className="btn w-full" onClick={() => setEdit({ kind: tab, name: '', visible: true, sort: list.length })}>إضافة</button>
        {list.map((row, i) => <div key={row.id} className="flex items-center gap-2 rounded-xl bg-white p-2">
          <b className={`flex-1 ${row.visible ? '' : 'opacity-40'}`}>{row.name}</b>
          {tab === 'category' && <><button aria-label="أعلى" disabled={!i} onClick={() => move(i, -1)}>⬆️</button><button aria-label="أسفل" disabled={i === list.length - 1} onClick={() => move(i, 1)}>⬇️</button></>}
          <button className="text-sm underline" onClick={() => save({ ...row, visible: !row.visible }).catch(e => setMsg(e.message))}>{row.visible ? 'إيقاف' : 'تفعيل'}</button>
          <button className="text-sm underline" onClick={() => setEdit(row)}>تعديل</button>
        </div>)}
      </>}
    </div>)
}
