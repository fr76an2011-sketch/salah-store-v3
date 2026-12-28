import { useEffect, useState } from 'react'
import { db } from './db'
export function useSaved(key, initial) {
  const [v, set] = useState(() => { try { return JSON.parse(localStorage.getItem(key)) ?? initial } catch { return initial } })
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(v)) } catch {} }, [key, v])
  return [v, set]
}
export function useStore() {
  const [data, setData] = useSaved('store2', { products: [], items: [], settings: {} })
  const [error, setError] = useState('')
  const load = async () => {
    const [p, i, s] = await Promise.all([db.from('products').select('*').order('name'),
      db.from('items').select('*').order('sort').order('name'), db.from('settings').select('data').single()])
    if (p.error || i.error || s.error) return setError('تعذّر التحديث. تحقق من الإنترنت ومن تشغيل upgrade.sql')
    setData({ products: p.data, items: i.data, settings: s.data.data }); setError('')
  }
  useEffect(() => {
    load()
    const ch = db.channel('store')
    for (const table of ['products', 'items', 'settings']) ch.on('postgres_changes', { event: '*', schema: 'public', table }, load)
    ch.subscribe()
    const wake = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', wake)
    return () => { db.removeChannel(ch); document.removeEventListener('visibilitychange', wake) }
  }, [])
  return { ...data, error, load }
}
