// lib/supabase.js — helper Supabase pakai fetch langsung (tanpa library).
// Dipakai HANYA di backend. Secret key tidak pernah dikirim ke browser.
const crypto = require('crypto');

const PENDING_MINUTES = 10; // batas waktu bayar/upload bukti

function cfg() {
  const url = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('ENV_MISSING');
  return { url, key };
}

// Panggilan generik ke Supabase. Return { ok, status, data, headers }.
async function sb(path, { method = 'GET', body, headers = {} } = {}) {
  const { url, key } = cfg();
  const isRaw = Buffer.isBuffer(body) || typeof body === 'string';
  const r = await fetch(url + path, {
    method,
    headers: { apikey: key, Authorization: 'Bearer ' + key, ...(isRaw ? {} : { 'Content-Type': 'application/json' }), ...headers },
    body: body === undefined ? undefined : isRaw ? body : JSON.stringify(body)
  });
  const text = await r.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
  return { ok: r.ok, status: r.status, data, headers: r.headers };
}

const enc = encodeURIComponent;

async function getProduct(id) {
  const r = await sb(`/rest/v1/products?id=eq.${enc(id)}&select=id,name,price,orig_price,stock,emoji,is_active&limit=1`);
  return r.ok && Array.isArray(r.data) ? r.data[0] || null : null;
}

// ---------------------------------------------------------------
// reserveStock: KURANGI stok secara ATOMIK saat order dibuat.
// Memanggil fungsi SQL reserve_stock (lihat supabase.sql) yang
// melakukan "UPDATE ... WHERE stock >= qty" => aman untuk order barengan.
// Return true kalau berhasil, false kalau stok tidak cukup.
// ---------------------------------------------------------------
async function reserveStock(product_id, qty) {
  const r = await sb('/rest/v1/rpc/reserve_stock', { method: 'POST', body: { p_id: product_id, p_qty: qty } });
  if (!r.ok) throw new Error('reserve_stock gagal: ' + JSON.stringify(r.data));
  return r.data === true;
}

// ---------------------------------------------------------------
// releaseStock: KEMBALIKAN stok (order kadaluarsa / ditolak / gagal simpan).
// Hanya dipanggil SEKALI per order, tepat setelah status berhasil diubah
// lewat update bersyarat (WHERE status = ...), supaya tidak dobel.
// ---------------------------------------------------------------
async function releaseStock(product_id, qty) {
  const r = await sb('/rest/v1/rpc/release_stock', { method: 'POST', body: { p_id: product_id, p_qty: qty } });
  if (!r.ok) console.error('release_stock gagal', product_id, qty, r.data);
  return r.ok;
}

async function getOrder(order_id) {
  const r = await sb(`/rest/v1/orders?order_id=eq.${enc(order_id)}&select=*&limit=1`);
  return r.ok && Array.isArray(r.data) ? r.data[0] || null : null;
}

// Update bersyarat: hanya baris dengan status di `fromStatuses` yang berubah.
// Return baris yang diupdate ([] kalau tidak ada yang cocok = sudah diproses).
async function updateOrderIf(order_id, fromStatuses, patch) {
  const list = fromStatuses.map(enc).join(',');
  const r = await sb(`/rest/v1/orders?order_id=eq.${enc(order_id)}&status=in.(${list})`, {
    method: 'PATCH', body: patch, headers: { Prefer: 'return=representation' }
  });
  return r.ok && Array.isArray(r.data) ? r.data : [];
}

// Ubah semua PENDING_PAYMENT > 10 menit jadi EXPIRED + kembalikan stok.
// Aman dipanggil berkali-kali / barengan: hanya baris yang BERHASIL diubah yang stoknya dikembalikan.
async function expireStaleOrders() {
  const cutoff = new Date(Date.now() - PENDING_MINUTES * 60 * 1000).toISOString();
  const r = await sb(`/rest/v1/orders?status=eq.PENDING_PAYMENT&created_at=lt.${enc(cutoff)}&select=order_id,product_id,qty`, {
    method: 'PATCH', body: { status: 'EXPIRED' }, headers: { Prefer: 'return=representation' }
  });
  const rows = r.ok && Array.isArray(r.data) ? r.data : [];
  for (const o of rows) await releaseStock(o.product_id, o.qty);
  return rows.length;
}

const sha = s => crypto.createHash('sha256').update(String(s)).digest();

// Cek ADMIN_KEY (header x-admin-key atau body.admin_key) dengan timingSafeEqual.
function checkAdmin(req, res) {
  const adminKey = process.env.ADMIN_KEY;
  if (!adminKey) { res.status(500).json({ error: 'Server belum dikonfigurasi' }); return false; }
  const given = (req.headers && req.headers['x-admin-key']) || (req.body && req.body.admin_key) || '';
  if (!crypto.timingSafeEqual(sha(given), sha(adminKey))) { res.status(401).json({ error: 'Kunci admin salah' }); return false; }
  return true;
}

// Body JSON (Vercel biasanya sudah mem-parse).
function getBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  try { return JSON.parse(req.body || '{}'); } catch (e) { return {}; }
}

function start(req, res, method) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== method) { res.setHeader('Allow', method); res.status(405).json({ error: 'Method tidak diizinkan' }); return false; }
  return true;
}

// Awal hari ini (WIB, UTC+7) dalam ISO UTC.
function startOfTodayWIB() {
  const wib = new Date(Date.now() + 7 * 3600 * 1000);
  return new Date(Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate()) - 7 * 3600 * 1000).toISOString();
}

function fail(res, e) {
  console.error(e);
  res.status(500).json({ error: e && e.message === 'ENV_MISSING' ? 'Server belum dikonfigurasi' : 'Terjadi kesalahan server' });
}

module.exports = { sb, enc, getProduct, reserveStock, releaseStock, getOrder, updateOrderIf, expireStaleOrders, checkAdmin, getBody, start, startOfTodayWIB, fail, PENDING_MINUTES };
