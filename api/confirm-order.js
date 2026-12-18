// api/confirm-order.js — admin konfirmasi sudah bayar. TIDAK menyentuh stok (sudah dikurangi saat order dibuat).
const S = require('../lib/supabase');
module.exports = async (req, res) => {
  if (!S.start(req, res, 'POST')) return;
  if (!S.checkAdmin(req, res)) return;
  try {
    const order_id = String(S.getBody(req).order_id || '');
    if (!/^VOC-\d{8}-\d{4}$/.test(order_id)) return res.status(400).json({ error: 'Order ID tidak valid' });
    // Update bersyarat: kalau diklik 2x, klik kedua tidak menemukan baris => tidak ada efek ganda.
    const rows = await S.updateOrderIf(order_id, ['WAITING_CONFIRMATION'], { status: 'PAID', paid_at: new Date().toISOString() });
    if (rows.length) return res.status(200).json({ ok: true, status: 'PAID' });
    const o = await S.getOrder(order_id);
    if (!o) return res.status(404).json({ error: 'Order tidak ditemukan' });
    if (o.status === 'PAID') return res.status(409).json({ error: 'Sudah dikonfirmasi' });
    res.status(400).json({ error: 'Order tidak bisa dikonfirmasi (status ' + o.status + ')' });
  } catch (e) { S.fail(res, e); }
};
