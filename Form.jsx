import { useState } from 'react'
import { upload } from './db'
// fields: [key, label, type, options]
export default function Form({ fields, initial, pin, onSave, onDelete, onClose }) {
  const [v, set] = useState(initial)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const put = (k, x) => set(o => ({ ...o, [k]: x }))
  const run = async fn => {
    setBusy(true); setMsg('')
    try { await fn() } catch (e) { setMsg(e.message) }
    setBusy(false)
  }
  return (
    <form className="space-y-2 rounded-2xl bg-white p-4" onSubmit={e => { e.preventDefault(); run(async () => { await onSave(v); onClose?.() }) }}>
      {fields.map(([k, label, type = 'text', options]) => <label key={k} className="block text-sm">{label}
        {type === 'select' ? <select required value={v[k] ?? ''} onChange={e => put(k, e.target.value)}><option value="">اختر</option>{options.map(o => <option key={o}>{o}</option>)}</select>
        : type === 'checkbox' ? <input type="checkbox" className="ms-2 !w-5" checked={!!v[k]} onChange={e => put(k, e.target.checked)} />
        : type === 'image' ? <>
            {v[k] && <img src={v[k]} alt="" className="h-24 object-contain" />}
            <input type="file" accept="image/*" disabled={busy} onChange={e => { const f = e.target.files[0]; if (f) run(async () => put(k, await upload(pin, f))) }} />
            {v[k] && <button type="button" className="text-price underline" onClick={() => put(k, '')}>إزالة الصورة</button>}
          </>
        : <input type={type} min={type === 'number' ? 0 : undefined} required={['name', 'price', 'stock'].includes(k)} value={v[k] ?? ''} onChange={e => put(k, e.target.value)} />}
      </label>)}
      {msg && <p role="alert" className="text-price">{msg}</p>}
      <div className="flex gap-2">
        <button className="btn flex-1" disabled={busy}>{busy ? 'انتظر…' : 'حفظ'}</button>
        {onClose && <button type="button" className="btn !bg-slate-500" onClick={onClose}>إغلاق</button>}
        {onDelete && <button type="button" className="btn !bg-price" disabled={busy} onClick={e => {
          if (e.currentTarget.dataset.sure) run(async () => { await onDelete(); onClose?.() })
          else { e.currentTarget.dataset.sure = 1; e.currentTarget.textContent = 'تأكيد؟' } }}>حذف</button>}
      </div>
    </form>)
}
