import { createClient } from '@supabase/supabase-js'
// public values: safe to ship in the browser (writes are protected in the database)
const url = import.meta.env.VITE_SUPABASE_URL || 'https://fgmkbbkpkaqcbtibrcwl.supabase.co'
const key = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_y_zRWS4Yu72mIzDEwSYoGw_x3ZCCPMG'
export const db = url && key ? createClient(url, key) : null
export async function rpc(name, args) {
  if (!db) throw new Error('اربط Supabase أولاً (راجع README)')
  const { data, error } = await db.rpc(name, args)
  if (error) throw new Error(error.message)
  return data
}
export async function upload(pin, file) {
  const img = await createImageBitmap(file)
  const k = Math.min(1, 1200 / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = img.width * k; c.height = img.height * k
  const g = c.getContext('2d')
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height)
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82))
  const name = await rpc('upload_ticket', { p_pin: pin })
  const bucket = db.storage.from('products')
  const { error } = await bucket.upload(name, blob, { contentType: 'image/jpeg' })
  if (error) throw new Error(error.message)
  return bucket.getPublicUrl(name).data.publicUrl
}
