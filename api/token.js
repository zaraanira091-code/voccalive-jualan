// Server token LiveKit untuk Vercel, tanpa library tambahan.
// Environment Variables: LIVEKIT_API_KEY, LIVEKIT_API_SECRET, HOST_KEY
const crypto = require('crypto');

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const hash = s => crypto.createHash('sha256').update(String(s)).digest();

module.exports = (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const { LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret, HOST_KEY } = process.env;
  if (!key || !secret || !HOST_KEY) return res.status(500).json({ error: 'Server belum dikonfigurasi' });

  const q = req.query || {};
  const room = String(q.room || '');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(room)) return res.status(400).json({ error: 'Nama room tidak valid' });

  const host = q.role === 'host';
  if (host && !crypto.timingSafeEqual(hash(q.hostkey || ''), hash(HOST_KEY)))
    return res.status(403).json({ error: 'Kode host salah' });

  const now = Math.floor(Date.now() / 1000);
  const body = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({
    iss: key,
    sub: (host ? 'host-' : 'viewer-') + crypto.randomUUID(),
    name: String(q.name || (host ? 'Host' : 'Penonton')).slice(0, 30),
    nbf: now - 10,
    exp: now + 6 * 3600,
    video: { room, roomJoin: true, canSubscribe: true, canPublish: host, canPublishData: true }
  });
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  res.status(200).json({ token: body + '.' + sig });
};
