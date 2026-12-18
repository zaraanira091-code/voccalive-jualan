// api/get-bukti.js — signed URL sementara (5 menit) untuk melihat bukti di bucket private.
const S = require('../lib/supabase');
module.exports = async (req, res) => {
  if (!S.start(req, res, 'GET')) return;
  if (!S.checkAdmin(req, res)) return;
  try {
    const order_id = String((req.query || {}).order_id || '');
    if (!/^VOC-\d{8}-\d{4}$/.test(order_id)) return res.status(400).json({ error: 'Order ID tidak valid' });
    const o = await S.getOrder(order_id);
    if (!o || !o.bukti_url) return res.status(404).json({ error: 'Bukti belum ada' });
    const r = await S.sb(`/storage/v1/object/sign/bukti/${o.bukti_url}`, { method: 'POST', body: { expiresIn: 300 } });
    if (!r.ok || !r.data || !r.data.signedURL) { console.error('sign gagal', r.status, r.data); return res.status(500).json({ error: 'Gagal membuat link bukti' }); }
    const base = String(process.env.SUPABASE_URL).replace(/\/+$/, '');
    const p = r.data.signedURL.startsWith('/storage/') ? r.data.signedURL : '/storage/v1' + r.data.signedURL;
    res.status(200).json({ url: base + p, expires_in: 300 });
  } catch (e) { S.fail(res, e); }
};
