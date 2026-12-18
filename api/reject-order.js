// api/reject-order.js — admin tolak order + kembalikan stok (sekali saja).
const S = require('../lib/supabase');
module.exports = async (req, res) => {
  if (!S.start(req, res, 'POST')) return;
  if (!S.checkAdmin(req, res)) return;
  try {
    const order_id = String(S.getBody(req).order_id || '');
    if (!/^VOC-\d{8}-\d{4}$/.test(order_id)) return res.status(400).json({ error: 'Order ID tidak valid' });
    const rows = await S.updateOrderIf(order_id, ['WAITING_CONFIRMATION', 'PENDING_PAYMENT'], { status: 'REJECTED' });
    if (!rows.length) {
      const o = await S.getOrder(order_id);
      if (!o) return res.status(404).json({ error: 'Order tidak ditemukan' });
      return res.status(409).json({ error: 'Order sudah diproses (status ' + o.status + ')' });
    }
    await S.releaseStock(rows[0].product_id, rows[0].qty); // hanya jalan kalau status BERHASIL berubah
    res.status(200).json({ ok: true, status: 'REJECTED' });
  } catch (e) { S.fail(res, e); }
};
