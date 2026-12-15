// Vercel Serverless Function: /api/token
// Env wajib di Vercel: LIVEKIT_API_KEY, LIVEKIT_API_SECRET, HOST_KEY
// Opsional: ALLOWED_ORIGIN (default "*")
const { AccessToken } = require('livekit-server-sdk');
const crypto = require('crypto');

function safeEqual(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', process.env.ALLOWED_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const { LIVEKIT_API_KEY, LIVEKIT_API_SECRET, HOST_KEY } = process.env;
  if (!LIVEKIT_API_KEY || !LIVEKIT_API_SECRET || !HOST_KEY) {
    return res.status(500).json({ error: 'Environment variable belum lengkap' });
  }

  const q = req.query || {};
  const room = String(q.room || '');
  const role = String(q.role || 'viewer');
  const name = String(q.name || (role === 'host' ? 'Host' : 'Penonton')).trim().slice(0, 30) || 'Anonim';

  if (!/^[A-Za-z0-9_-]{1,64}$/.test(room)) return res.status(400).json({ error: 'Nama room tidak valid' });
  if (role !== 'host' && role !== 'viewer') return res.status(400).json({ error: 'Role tidak valid' });

  const isHost = role === 'host';
  if (isHost && !safeEqual(String(q.hostkey || '').trim(), String(HOST_KEY).trim())) {
    return res.status(403).json({ error: 'Kode host salah' });
  }

  // identity dibuat server (unik) supaya penonton tidak bisa menyamar jadi host
  const identity = (isHost ? 'host-' : 'viewer-') + crypto.randomBytes(6).toString('hex');

  try {
    const at = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, { identity, name, ttl: '6h' });
    at.addGrant({
      room,
      roomJoin: true,
      canPublish: isHost,
      canSubscribe: true,
      canPublishData: true,
    });
    const token = await at.toJwt();
    return res.status(200).json({ token });
  } catch (e) {
    return res.status(500).json({ error: 'Gagal membuat token' });
  }
};
