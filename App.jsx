import { useEffect, useState } from 'react'
import { useStore, useSaved } from './useStore'
import { rpc } from './db'
import Form from './Form'
import Admin from './Admin'

const money = n => `${Number(n).toLocaleString('en-US')} د.ع`
const TABS = [['home', '🏠', 'الرئيسية'], ['cart', '🛒', 'العربة'], ['brands', '🏷️', 'الماركات'], ['settings', '⚙️', 'الإعدادات']]
const session = (k, v) => { try { if (v === undefined) return sessionStorage.getItem(k) || ''; sessionStorage.setItem(k, v) } catch {} return '' }
const left = ms => `${Math.floor(ms / 864e5)} يوم ${new Date(ms % 864e5).toISOString().slice(11, 19)}`
const local = iso => iso ? new Date(new Date(iso) - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : ''

export default function App() {
  const store = useStore()
  const { settings: s, items, products } = store
  const [tab, setTab] = useSaved('tab', 'home')
  const [cart, setCart] = useSaved('cart', {})
  const [device] = useSaved('device', Date.now().toString(36) + Math.random().toString(36).slice(2))
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('الكل')
  const [brand, setBrand] = useState('')
  const [sort, setSort] = useState('')
  const [auth, setAuth] = useState(() => ({ pin: session('pin'), role: session('role') }))
  const [editing, setEditing] = useState(null)
  const [coupon, setCoupon] = useState('')
  const [off, setOff] = useState(0)
  const [prize, setPrize] = useState('')
  const [spinning, setSpinning] = useState(false)
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  useEffect(() => {
    const root = document.documentElement.style
    if (s.color) root.setProperty('--c', s.color)
    if (s.accent) root.setProperty('--a', s.accent)
    document.title = s.name || 'محل السيد صلاح'
  }, [s])

  const kind = k => items.filter(i => i.kind === k && i.visible)
  const hidden = (k, name) => items.some(i => i.kind === k && i.name === name && !i.visible)
  const view = p => {
    const ended = p.offer_ends && new Date(p.offer_ends) <= now
    const price = ended && p.old_price ? p.old_price : p.price
    return { ...p, now: price, sale: p.old_price > price, hot: p.featured && !ended, timer: p.offer_ends && !ended ? new Date(p.offer_ends) - now : 0 }
  }
  const all = products.map(view)
  const visible = all.filter(p => !hidden('category', p.category) && !hidden('brand', p.brand))
  let shown = (auth.pin ? all : visible).filter(p =>
    `${p.name} ${p.brand}`.toLowerCase().includes(q.trim().toLowerCase()) &&
    (cat === 'الكل' || (cat === 'العروض' ? p.hot || p.sale : p.category === cat)) && (!brand || p.brand === brand))
  if (sort) shown = [...shown].sort((a, b) => sort === 'low' ? a.now - b.now : b.now - a.now)

  const lines = visible.map(p => ({ p, n: Math.min(cart[p.id] || 0, p.stock) })).filter(l => l.n)
  const sum = lines.reduce((t, l) => t + l.n * l.p.now, 0)
  const total = Math.round(sum * (1 - off / 100))
  const setQty = (p, n) => setCart(c => ({ ...c, [p.id]: Math.max(0, Math.min(n, p.stock)) }))

  const login = async ({ code }) => {
    const role = await rpc('role_of', { p_pin: code })
    if (!role) throw new Error('الرمز غير صحيح')
    session('pin', code); session('role', role); setAuth({ pin: code, role })
  }
  const logout = () => { session('pin', ''); session('role', ''); setAuth({ pin: '', role: '' }) }
  const applyCoupon = async () => {
    try { const v = await rpc('check_coupon', { p_code: coupon }); setOff(Math.min(100, v || 0)); if (!v) alert('الكود غير صالح') } catch (e) { alert(e.message) }
  }
  const order = async () => {
    let v = 0
    if (off) { try { v = Math.min(100, await rpc('check_coupon', { p_code: coupon }) || 0) } catch {} setOff(v) }
    const text = [...lines.map(l => `${l.p.name} × ${l.n} = ${money(l.p.now * l.n)}`), v ? `كوبون ${coupon}: -${v}%` : '', `المجموع: ${money(Math.round(sum * (1 - v / 100)))}`].filter(Boolean).join('\n')
    location.href = `https://wa.me/${String(s.whatsapp).replace(/\D/g, '')}?text=${encodeURIComponent(text)}`
  }
  const spin = async () => {
    setSpinning(true); setPrize('')
    try { const won = await rpc('spin', { p_device: device }); setTimeout(() => { setPrize(won); setSpinning(false) }, 2000) }
    catch (e) { setPrize(e.message); setSpinning(false) }
  }

  const fields = [['name', 'اسم المنتج'], ['image', 'اختيار صورة من الجهاز/الاستوديو', 'image'],
    ['category', 'القسم', 'select', items.filter(i => i.kind === 'category').map(i => i.name)],
    ['brand', 'الماركة', 'select', items.filter(i => i.kind === 'brand').map(i => i.name)],
    ['price', 'السعر الحالي (د.ع)', 'number'], ['old_price', 'السعر القديم', 'number'], ['stock', 'الكمية', 'number'],
    ['featured', 'عرض مميز', 'checkbox'], ['offer_ends', 'ينتهي العرض في (يتطلب السعر القديم)', 'datetime-local']]
  const saveProduct = async v => {
    await rpc('save_row', { p_pin: auth.pin, p_table: 'products', p: { ...v, price: +v.price, stock: +v.stock,
      old_price: v.old_price ? +v.old_price : null, offer_ends: v.offer_ends ? new Date(v.offer_ends).toISOString() : null } })
    await store.load()
  }
  const edit = p => setEditing({ ...p, offer_ends: local(p.offer_ends) })
  const chip = (on, label, click) => <button key={label} onClick={click} aria-pressed={on} className={`shrink-0 rounded-full border px-4 py-2 text-sm font-bold ${on ? 'border-teal bg-teal text-white' : 'bg-white'}`}>{label}</button>

  return (
    <div className="mx-auto max-w-2xl pb-28">
      {s.ticker && <div className="overflow-hidden whitespace-nowrap bg-sun py-1 text-sm font-bold text-white"><div className="ticker">{s.ticker}</div></div>}
      <header className="bg-teal px-4 py-3 text-white">
        <h1 className="mb-3 flex items-center gap-2 text-2xl font-extrabold">{s.logo && <img src={s.logo} alt="" className="h-10 w-10 rounded-full bg-white object-contain" />}{s.name || 'محل السيد صلاح'}</h1>
        <input className="text-slate-800" type="search" placeholder="ابحث عن منتج أو ماركة" value={q} onChange={e => { setQ(e.target.value); setTab('home') }} />
      </header>
      <div className="bg-teal"><div className="awning" /></div>
      {store.error && <p role="alert" className="m-3 text-price">{store.error}</p>}
      <main className="p-3">
        {tab === 'home' && <>
          <div className="mb-3 flex snap-x snap-mandatory gap-2 overflow-x-auto">{kind('banner').filter(b => b.image).map(b => <img key={b.id} src={b.image} alt={b.name} className="aspect-[2/1] w-full shrink-0 snap-center rounded-2xl object-cover" />)}</div>
          {s.wheel_on && <div className="mb-3 rounded-2xl bg-white p-4 text-center">
            <div aria-hidden className={`wheel mx-auto mb-2 h-28 w-28 rounded-full ${spinning ? 'animate-spin' : ''}`} />
            <button className="btn" disabled={spinning} onClick={spin}>جرّب عجلة الحظ</button>
            <p role="status" className="mt-2 font-extrabold">{prize}</p></div>}
          <div className="flex gap-2 overflow-x-auto pb-2">{['الكل', 'العروض'].map(c => chip(cat === c, c, () => setCat(c)))}
            {kind('category').map(c => <button key={c.id} onClick={() => setCat(c.name)} aria-pressed={cat === c.name} className={`flex shrink-0 items-center gap-1 rounded-full border px-4 py-2 text-sm font-bold ${cat === c.name ? 'bg-teal text-white' : 'bg-white'}`}>{c.image && <img src={c.image} alt="" className="h-6 w-6 object-contain" />}{c.name}</button>)}</div>
          <div className="my-2 flex flex-wrap gap-2">
            {chip(sort === 'low', 'الأقل سعراً', () => setSort(sort === 'low' ? '' : 'low'))}
            {chip(sort === 'high', 'الأعلى سعراً', () => setSort(sort === 'high' ? '' : 'high'))}
            {brand && chip(true, `${brand} ✕`, () => setBrand(''))}</div>
          {auth.pin && <button className="btn mb-3 w-full" onClick={() => edit({ name: '', price: '', stock: 1 })}>إضافة منتج</button>}
          {!shown.length && <p className="py-10 text-center">لا توجد منتجات هنا.</p>}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{shown.map(p => <article key={p.id} className="flex flex-col rounded-2xl bg-white p-3">
            <div className="flex min-h-6 justify-between text-xs font-bold">
              {p.hot && <span className="rounded-full bg-sun px-2 py-1 text-white">عرض مميز</span>}
              {p.sale && <span dir="ltr" className="rounded-full bg-slate-100 px-2 py-1 text-teal">-{Math.round((1 - p.now / p.old_price) * 100)}%</span>}</div>
            <div className="my-2 grid aspect-square place-items-center text-5xl">{p.image ? <img src={p.image} alt={p.name} loading="lazy" className="h-full w-full object-contain" /> : '📦'}</div>
            <h2 className="flex-1 text-sm font-bold">{p.name}</h2>
            <p className="text-lg font-extrabold text-price">{money(p.now)}</p>
            {p.sale && <s className="text-xs text-slate-400">{money(p.old_price)}</s>}
            {p.timer > 0 && <p className="text-xs font-bold text-sun">ينتهي خلال {left(p.timer)}</p>}
            <p className="mb-2 text-xs text-slate-500">{p.brand}{auth.pin && ` | المتوفر: ${p.stock}`}</p>
            {auth.pin ? <button className="btn !bg-sun" onClick={() => edit(products.find(x => x.id === p.id))}>تعديل</button>
              : <button className="btn" disabled={(cart[p.id] || 0) >= p.stock} onClick={() => setQty(p, (cart[p.id] || 0) + 1)}>{!p.stock ? 'نفدت الكمية' : cart[p.id] ? `في العربة: ${Math.min(cart[p.id], p.stock)}` : 'أضف للعربة'}</button>}
          </article>)}</div>
        </>}
        {tab === 'cart' && (lines.length ? <div className="space-y-2">
          {lines.map(({ p, n }) => <div key={p.id} className="flex items-center gap-2 rounded-2xl bg-white p-3">
            <div className="flex-1"><b>{p.name}</b><p className="text-price">{money(p.now * n)}</p></div>
            <button className="btn" aria-label="أنقص" onClick={() => setQty(p, n - 1)}>−</button><b>{n}</b>
            <button className="btn" aria-label="زد" disabled={n >= p.stock} onClick={() => setQty(p, n + 1)}>+</button></div>)}
          <div className="flex gap-2"><input placeholder="كود الخصم" value={coupon} onChange={e => { setCoupon(e.target.value); setOff(0) }} /><button className="btn" onClick={applyCoupon}>تطبيق</button></div>
          <p className="py-2 text-xl font-extrabold">المجموع: {money(total)} {off > 0 && <span className="text-sm text-teal">(خصم {off}%)</span>}</p>
          {s.whatsapp && <button className="btn w-full" onClick={order}>إرسال الطلب عبر واتساب</button>}
          <button className="text-price underline" onClick={() => setCart({})}>إفراغ العربة</button>
        </div> : <p className="py-10 text-center">العربة فارغة.</p>)}
        {tab === 'brands' && <div className="grid grid-cols-2 gap-3">{kind('brand').map(b => <button key={b.id} className="rounded-2xl bg-white p-4 font-bold" onClick={() => { setBrand(b.name); setCat('الكل'); setQ(''); setTab('home') }}>
          {b.image && <img src={b.image} alt="" className="mx-auto mb-1 h-14 object-contain" />}{b.name}</button>)}</div>}
        {tab === 'settings' && (auth.pin ? <div className="space-y-3">
            <button className="btn w-full !bg-slate-500" onClick={logout}>خروج ({auth.role === 'admin' ? 'مدير' : 'عامل'})</button>
            <Admin store={store} pin={auth.pin} role={auth.role} /></div>
          : <Form fields={[['code', 'رمز المدير أو العامل', 'password']]} initial={{}} onSave={login} />)}
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-20 mx-auto flex max-w-2xl rounded-t-3xl bg-teal pb-[env(safe-area-inset-bottom)] text-white">
        {TABS.map(([id, icon, label]) => <button key={id} onClick={() => setTab(id)} className={`flex-1 py-3 text-xs ${tab === id ? 'font-extrabold underline' : ''}`}><span className="block text-xl">{icon}</span>{label}</button>)}
      </nav>
      {editing && <div className="fixed inset-0 z-30 overflow-auto bg-black/50 p-4">
        <Form pin={auth.pin} fields={fields} initial={editing} onSave={saveProduct} onClose={() => setEditing(null)}
          onDelete={auth.role === 'admin' && editing.id ? async () => { await rpc('delete_row', { p_pin: auth.pin, p_table: 'products', p_id: editing.id }); await store.load() } : null} /></div>}
    </div>)
}
