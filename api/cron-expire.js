// api/cron-expire.js — PENDING_PAYMENT > 10 menit => EXPIRED + stok kembali.
// WAITING_CONFIRMATION sengaja TIDAK disentuh (admin yang memutuskan).
// Boleh dipanggil Vercel Cron (header Authorization: Bearer CRON_SECRET) atau manual dengan ADMIN_KEY.
const crypto = require('crypto');
const S = require('../lib/supabase');
const sha = s => crypto.createHash('sha256').update(String(s)).digest();
const same = (a, b) => !!b && crypto.timingSafeEqual(sha(a), sha(b));

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const key = req.headers['x-admin-key'] || '';
  const ok = same(bearer, process.env.CRON_SECRET) || same(bearer, process.env.ADMIN_KEY) || same(key, process.env.ADMIN_KEY);
  if (!ok) return res.status(401).json({ error: 'Tidak diizinkan' });
  try { res.status(200).json({ ok: true, expired: await S.expireStaleOrders() }); } catch (e) { S.fail(res, e); }
};
