// api/create-qris.js — buat order + QRIS dinamis. Harga/total SELALU dari Supabase.
const S = require('../lib/supabase');

const ONGKIR_OK = [12000, 14000, 15000];

/* ===== QRIS / EMVCo ===== */

// CRC-16/CCITT-FALSE: poly 0x1021, init 0xFFFF, tanpa reflect/xorout.
function crc16ccittFalse(str) {
  let crc = 0xFFFF;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

// Pecah string TLV (tag 2 digit + panjang 2 digit + value) jadi [{tag, value}].
function parseEMVCo(str) {
  const out = []; let i = 0;
  while (i < str.length) {
    const tag = str.substr(i, 2), len = parseInt(str.substr(i + 2, 2), 10);
    if (!/^\d{2}$/.test(tag) || !Number.isInteger(len) || i + 4 + len > str.length) throw new Error('QRIS statis tidak valid');
    out.push({ tag, value: str.substr(i + 4, len) });
    i += 4 + len;
  }
  return out;
}
const tlv = a => a.map(x => x.tag + String(x.value.length).padStart(2, '0') + x.value).join('');
function setTag(arr, tag, value) { // ganti kalau ada, kalau tidak sisipkan sesuai urutan tag
  const f = arr.find(x => x.tag === tag);
  if (f) { f.value = value; return; }
  let idx = arr.findIndex(x => x.tag > tag); if (idx < 0) idx = arr.length;
  arr.splice(idx, 0, { tag, value });
}

// Statis -> dinamis: 01="12", 54=total, 62.07=order_id, CRC dihitung ulang.
function buildDynamicQRIS(staticStr, total, orderId) {
  const clean = String(staticStr).trim();
  const f = parseEMVCo(clean).filter(x => x.tag !== '63'); // buang CRC lama
  setTag(f, '01', '12');
  setTag(f, '54', String(Math.round(total)));
  const t62 = f.find(x => x.tag === '62');
  const sub = t62 ? parseEMVCo(t62.value) : [];
  setTag(sub, '07', orderId);
  setTag(f, '62', tlv(sub));
  const body = tlv(f) + '6304';
  return body + crc16ccittFalse(body);
}

/* ===== Handler ===== */
const cleanText = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

module.exports = async (req, res) => {
  if (!S.start(req, res, 'POST')) return;
  try {
    const staticQris = process.env.QRIS_STATIC_STRING;
    if (!staticQris || staticQris === 'ISI_DENGAN_STRING_QRIS_STATIS_TOKO') return res.status(500).json({ error: 'QRIS toko belum dikonfigurasi' });

    const b = S.getBody(req);
    const product_id = Number(b.product_id), qty = Number(b.qty), ongkir = Number(b.ongkir);
    const variant = cleanText(b.variant, 40) || 'Standar';
    const customer_name = cleanText(b.customer_name, 60);
    const customer_phone = String(b.customer_phone || '').replace(/\D/g, '');
    const customer_address = cleanText(b.customer_address, 300);

    // Validasi input
    if (!Number.isInteger(product_id) || product_id < 1) return res.status(400).json({ error: 'Produk tidak valid' });
    if (!Number.isInteger(qty) || qty < 1 || qty > 10) return res.status(400).json({ error: 'Jumlah harus 1-10' });
    if (!ONGKIR_OK.includes(ongkir)) return res.status(400).json({ error: 'Ongkir tidak valid' });
    if (customer_name.length < 2) return res.status(400).json({ error: 'Nama belum diisi' });
    if (customer_phone.length < 9 || customer_phone.length > 15) return res.status(400).json({ error: 'Nomor WhatsApp tidak valid' });
    if (customer_address.length < 10) return res.status(400).json({ error: 'Alamat belum lengkap' });

    await S.expireStaleOrders(); // balikin stok order basi dulu (cadangan kalau cron belum jalan)

    // Harga dari Supabase, BUKAN dari frontend
    const p = await S.getProduct(product_id);
    if (!p || !p.is_active) return res.status(400).json({ error: 'Produk tidak ditemukan' });
    const total = p.price * qty + ongkir;
    if (p.stock < qty) return res.status(400).json({ error: 'Stok habis' });

    // Kunci stok secara atomik
    if (!(await S.reserveStock(product_id, qty))) return res.status(400).json({ error: 'Stok habis' });

    try {
      let row = null;
      const ymd = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10).replace(/-/g, '');
      for (let i = 0; i < 10 && !row; i++) {
        const order_id = `VOC-${ymd}-${String(Math.floor(Math.random() * 10000)).padStart(4, '0')}`;
        const qris_string = buildDynamicQRIS(staticQris, total, order_id);
        const r = await S.sb('/rest/v1/orders', {
          method: 'POST', headers: { Prefer: 'return=representation' },
          body: { order_id, product_id, product_name: p.name, variant, qty, price: p.price, ongkir, total, customer_name, customer_phone, customer_address, status: 'PENDING_PAYMENT', qris_string }
        });
        if (r.ok && Array.isArray(r.data) && r.data[0]) row = r.data[0];
        else if (r.status !== 409) throw new Error('Simpan order gagal: ' + JSON.stringify(r.data)); // 409 = order_id kembar, coba lagi
      }
      if (!row) throw new Error('Gagal membuat order_id unik');
      const created = new Date(row.created_at).getTime();
      return res.status(200).json({
        order_id: row.order_id, total, qris_string: row.qris_string,
        merchant_name: process.env.MERCHANT_NAME || '',
        expires_at: new Date(created + S.PENDING_MINUTES * 60000).toISOString(), server_now: new Date().toISOString()
      });
    } catch (e) {
      await S.releaseStock(product_id, qty); // order gagal tersimpan => stok dikembalikan
      throw e;
    }
  } catch (e) { S.fail(res, e); }
};
module.exports.parseEMVCo = parseEMVCo; module.exports.buildDynamicQRIS = buildDynamicQRIS; module.exports.crc16ccittFalse = crc16ccittFalse;
