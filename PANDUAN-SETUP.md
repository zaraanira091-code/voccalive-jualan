# Panduan Setup Live Jualan Mandiri (LiveKit + Vercel)

## 1. Daftar LiveKit Cloud (gratis)
1. Buka https://cloud.livekit.io lalu daftar (Google/GitHub/email).
2. Buat Project baru, misalnya `vocca`.
3. Masuk ke Settings, lalu salin **URL** (bentuknya `wss://vocca-abc123.livekit.cloud`).
4. Buka menu Keys, klik Create key. Salin **API Key** dan **API Secret**.
   API Secret hanya tampil sekali dan JANGAN ditaruh di HTML.

## 2. Deploy server token ke Vercel (gratis)
1. Buat folder `live-token-server` berisi:
   - `package.json`
   - folder `api` berisi `token.js`
2. Upload folder itu ke repo GitHub baru (atau pakai `vercel` CLI).
3. Di https://vercel.com klik Add New, Project, pilih repo itu, lalu Deploy.
4. Buka Project, Settings, Environment Variables, lalu tambahkan 3 variabel:
   - `LIVEKIT_API_KEY` = API Key tadi
   - `LIVEKIT_API_SECRET` = API Secret tadi
   - `HOST_KEY` = kode rahasia buatan Anda (misalnya `kopi-susu-2026`). Ini dipakai di kolom "Kode host" supaya hanya Anda yang bisa jadi host.
5. Klik Redeploy supaya variabel terbaca.
6. Tes di browser: `https://NAMA-PROJECT.vercel.app/api/token?room=tes&name=Budi&role=viewer`
   Kalau muncul `{"token":"..."}` berarti server jalan.

## 3. Ganti config di live.html
Buka `live.html` di editor, ubah 2 baris paling atas di dalam `<script>`:
```js
const LIVEKIT_URL = "wss://vocca-abc123.livekit.cloud";
const TOKEN_SERVER_URL = "https://NAMA-PROJECT.vercel.app/api/token";
```
Ganti juga `SELLER_WA` dengan nomor WhatsApp toko (format 62...).

Lalu taruh `live.html` di tempat yang bisa dibuka lewat **HTTPS** (kamera HP butuh HTTPS).
Cara mudah: masukkan ke folder `public/` di project Vercel yang sama, atau upload ke Netlify/GitHub Pages.
Membuka file langsung dari HP (file://) tidak akan bisa memakai kamera.

## 4. Cara tes dengan 2 HP
**HP 1 (Host)**
1. Buka link live.html, tekan **Mode Host**.
2. Isi nama host, nama room (`vocca-malam-ini`), dan Kode host (`HOST_KEY`).
3. Tekan **Mulai Live**, izinkan kamera dan mikrofon.
4. Pin produk dan coba kirim chat.

**HP 2 (Penonton)**
1. Di HP 1 tekan **Salin Link Live** atau **Bagikan ke WhatsApp**, lalu buka link itu di HP 2
   (link berakhiran `#penonton`, tombol Host disembunyikan).
2. Lolos gerbang 21+, isi nama panggilan, tekan **Masuk Live**.
3. Di iPhone, tekan **🔊 Nyalakan Suara** supaya audio keluar (aturan Safari).
4. Coba chat, tombol hati, dan pin produk dari host.

## Jika bermasalah
- "Gagal masuk: Server token error 500": variabel lingkungan belum lengkap, atau belum Redeploy.
- "Kode host salah": isi Kode host sama persis dengan `HOST_KEY`.
- Kamera tidak menyala: pastikan halaman dibuka lewat https:// dan izin kamera diberikan.
- Tidak ada suara di iPhone: tekan tombol Nyalakan Suara, dan pastikan HP tidak dalam mode senyap.
