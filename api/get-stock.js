// api/get-stock.js — stok & harga real-time dari Supabase (publik, hanya data aman).
const S = require('../lib/supabase');
module.exports = async (req, res) => {
  if (!S.start(req, res, 'GET')) return;
  try {
    const id = Number((req.query || {}).id);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Produk tidak valid' });
    await S.expireStaleOrders();
    const p = await S.getProduct(id);
    if (!p || !p.is_active) return res.status(404).json({ error: 'Produk tidak ditemukan' });
    res.status(200).json({ id: p.id, name: p.name, price: p.price, orig_price: p.orig_price, stock: p.stock });
  } catch (e) { S.fail(res, e); }
};
