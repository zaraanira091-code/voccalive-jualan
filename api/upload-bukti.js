// api/upload-bukti.js — terima bukti transfer (base64), simpan ke bucket PRIVATE "bukti".
const S = require('../lib/supabase');
const MAX_BYTES = 2 * 1024 * 1024;

function detect(buf) { // cek isi file asli (bukan sekadar nama/ekstensi)
  if (buf.length > 3 && buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return { ext: 'jpg', type: 'image/jpeg' };
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))) return { ext: 'png', type: 'image/png' };
  return null;
}

module.exports = async (req, res) => {
  if (!S.start(req, res, 'POST')) return;
  try {
    const b = S.getBody(req);
    const order_id = String(b.order_id || '');
    if (!/^VOC-\d{8}-\d{4}$/.test(order_id)) return res.status(400).json({ error: 'Order ID tidak valid' });
    const b64 = String(b.image_base64 || '').replace(/^data:[^;]+;base64,/, '');
    if (!b64) return res.status(400).json({ error: 'Gambar kosong' });
    const buf = Buffer.from(b64, 'base64');
    if (buf.length > MAX_BYTES) return res.status(400).json({ error: 'Ukuran gambar maksimal 2MB' });
    const kind = detect(buf);
    if (!kind) return res.status(400).json({ error: 'File harus gambar JPG/PNG' });

    const o = await S.getOrder(order_id);
    if (!o) return res.status(404).json({ error: 'Order tidak ditemukan' });
    if (o.status !== 'PENDING_PAYMENT') return res.status(400).json({ error: o.status === 'EXPIRED' ? 'QR sudah kadaluarsa, buat QR baru' : 'Bukti sudah dikirim / order sudah diproses' });
    if (Date.now() - new Date(o.created_at).getTime() > (S.PENDING_MINUTES + 1) * 60000) return res.status(400).json({ error: 'QR sudah kadaluarsa, buat QR baru' });

    const path = `${order_id}.${kind.ext}`;
    const up = await S.sb(`/storage/v1/object/bukti/${path}`, { method: 'POST', body: buf, headers: { 'Content-Type': kind.type, 'x-upsert': 'true' } });
    if (!up.ok) { console.error('upload gagal', up.status, up.data); return res.status(500).json({ error: 'Gagal menyimpan bukti' }); }

    const rows = await S.updateOrderIf(order_id, ['PENDING_PAYMENT'], { status: 'WAITING_CONFIRMATION', bukti_url: path, bukti_uploaded_at: new Date().toISOString() });
    if (!rows.length) return res.status(400).json({ error: 'Order sudah tidak bisa menerima bukti (kadaluarsa/diproses)' });
    res.status(200).json({ ok: true, bukti_url: path });
  } catch (e) { S.fail(res, e); }
};
