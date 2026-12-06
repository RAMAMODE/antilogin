# Secure Gate (versi Vercel + MongoDB)

Web login yang bisa di-deploy ke Vercel. Data (user, session, rate-limit)
disimpan di MongoDB — bukan file lokal — karena filesystem di Vercel
ephemeral dan tidak dibagi antar instance. Akun web **hanya** bisa
dibuat/dihapus/direset lewat bot Telegram (mode webhook), dan bot cuma mau
nurut ke Telegram ID yang terdaftar sebagai developer.

## Kenapa arsitekturnya begini (baca dulu sebelum tanya "kok ribet")

Vercel itu serverless: tiap request bisa dijalankan di instance server yang
beda-beda, dan tidak ada disk permanen yang dibagi antar instance. Makanya:

- **Database** pakai MongoDB (Atlas atau lainnya), bukan file JSON.
- **Session login** disimpan di MongoDB (`connect-mongo`), bukan file.
- **Rate-limit anti brute-force** disimpan di MongoDB, bukan memory - kalau
  pakai memory, tiap instance punya hitungan sendiri-sendiri dan proteksinya
  jadi percuma.
- **Bot Telegram pakai webhook**, bukan `bot.launch()` (long polling).
  Long polling butuh proses yang hidup terus, serverless function cuma
  hidup pas ada request lalu mati lagi.

## Struktur project

```
secure-gate/
├── api/
│   ├── index.js         -> entry point web buat Vercel (export app Express)
│   └── bot.js            -> entry point webhook Telegram buat Vercel
├── app.js                -> definisi Express app (dipakai lokal & Vercel)
├── server.js              -> jalanin app.js secara lokal (npm run dev)
├── bot/botInstance.js      -> semua command bot (role developer)
├── lib/
│   ├── mongo.js            -> koneksi MongoDB (cached, aman buat serverless)
│   ├── users.js             -> operasi user (add/remove/reset/verify)
│   ├── password.js          -> generator password acak
│   └── loginSecurity.js      -> lockout anti brute-force (per-user & per-IP)
├── middleware/
│   ├── requireAuth.js          -> blokir halaman yang butuh login
│   └── csrf.js                  -> proteksi CSRF
├── routes/authRoutes.js          -> /login, /logout, /dashboard
├── scripts/
│   ├── init-db.js                 -> bikin index MongoDB (jalankan sekali)
│   ├── set-webhook.js              -> daftarin webhook ke Telegram
│   └── dev-bot-polling.js           -> jalanin bot lokal tanpa webhook (testing)
├── views/                           -> halaman EJS (login, dashboard, error)
├── public/css/style.css
└── vercel.json                       -> konfigurasi routing Vercel
```

## 1. Siapkan MongoDB

Paling gampang pakai [MongoDB Atlas](https://www.mongodb.com/atlas) (ada
tier gratis). Bikin cluster, bikin database user, lalu ambil connection
string-nya (bentuknya `mongodb+srv://user:pass@cluster0.xxxxx.mongodb.net/secure_gate`).

## 2. Install dependency (lokal)

```bash
npm install
```

## 3. Konfigurasi

```bash
cp .env.example .env
```

Isi semua nilai di `.env` (lihat komentar di file itu untuk masing-masing):
`SESSION_SECRET`, `MONGODB_URI`, `BOT_TOKEN`, `DEVELOPER_IDS`,
`TELEGRAM_WEBHOOK_SECRET`.

## 4. Bikin index MongoDB (sekali saja)

```bash
npm run init-db
```

## 5. Deploy ke Vercel

```bash
npm install -g vercel   # kalau belum ada
vercel login
vercel
```

Setelah deploy pertama, masuk ke **Project Settings -> Environment
Variables** di dashboard Vercel, masukkan semua variable yang sama seperti
di `.env` kamu (`SESSION_SECRET`, `MONGODB_URI`, `MONGODB_DB`, `BOT_TOKEN`,
`DEVELOPER_IDS`, `TELEGRAM_WEBHOOK_SECRET`, `COOKIE_SECURE=true`,
`NODE_ENV=production`), lalu deploy ulang:

```bash
vercel --prod
```

## 6. Daftarin webhook bot ke Telegram (sekali, atau tiap ganti domain)

```bash
node scripts/set-webhook.js https://nama-app-kamu.vercel.app
```

Script ini bilang ke Telegram "kirim semua pesan buat bot ini ke
`https://nama-app-kamu.vercel.app/api/bot`", sekalian kirim secret token
biar endpoint kita tahu request itu beneran dari Telegram dan bukan orang
iseng yang nebak URL.

## 7. Bikin akun pertama

Chat ke bot Telegram kamu dari akun yang ID-nya ada di `DEVELOPER_IDS`:

```
/adduser admin
```

Bot balas username + password (dibuat otomatis, acak, kuat). Password
**tidak disimpan** dalam bentuk asli di mana pun — yang disimpan cuma hash
bcrypt-nya. Lupa? Tinggal `/resetpassword admin`.

| Command | Fungsi |
|---|---|
| `/adduser <username> [password]` | Buat akun baru. Password opsional, kalau kosong dibuat otomatis. |
| `/resetpassword <username>` | Ganti password akun jadi password acak baru. |
| `/removeuser <username>` | Hapus akun. |
| `/listusers` | Lihat semua akun (tanpa password). |

Yang bukan developer kalau chat ke bot ini cuma dibalas "akses ditolak".

## Testing lokal (opsional, tanpa Vercel dulu)

```bash
npm run dev          # web di http://localhost:3000
npm run dev:bot       # bot mode polling (ga butuh URL publik)
```

Catatan: mode polling (`dev:bot`) cuma buat testing di laptop. Di Vercel,
bot JALAN LEWAT WEBHOOK (`api/bot.js`), bukan mode ini.

## Kenapa ini aman (ringkas)

- **Password**: hash bcrypt (cost 12), tidak pernah disimpan/dicatat dalam
  bentuk asli.
- **Login generik**: pesan error selalu "username atau password salah",
  tidak membocorkan apakah username-nya ada.
- **Anti brute-force 2 lapis, disimpan di MongoDB** (bukan memory, jadi
  tetap efektif walau request nyebar ke banyak instance serverless):
  kunci per-username (5x gagal = 15 menit) + kunci per-IP (20x gagal =
  15 menit).
- **Session**: disimpan di MongoDB, cookie `httpOnly` + `sameSite=strict`
  + `secure` (HTTPS saja), session ID di-generate ulang tiap login
  berhasil (anti session fixation).
- **CSRF token** wajib di setiap form POST.
- **Webhook bot diverifikasi** lewat secret token header - request ke
  `/api/bot` yang tidak bawa token yang benar langsung ditolak.
- **Helmet**: header keamanan standar + Content-Security-Policy.
- **Tidak ada halaman daftar/signup** di web — satu-satunya jalan masuk
  data user adalah lewat bot dengan role developer.
- **Username unik dijamin di level database** (unique index MongoDB),
  bukan cuma dicek di kode aplikasi.

## Checklist sebelum serius dipakai

1. Pastikan `COOKIE_SECURE=true` dan `NODE_ENV=production` di Environment
   Variables Vercel.
2. Jangan commit `.env` ke git (sudah dikecualikan lewat `.gitignore`).
3. Backup database MongoDB secara berkala.
4. Kalau `SESSION_SECRET` pernah bocor, ganti nilainya dan redeploy — semua
   sesi yang aktif otomatis logout.
5. Kalau pindah domain Vercel, jalankan ulang `scripts/set-webhook.js`
   dengan domain baru.

## Kalau `vercel` gagal build gara-gara `bcrypt`

`bcrypt` itu native module (butuh kompilasi). Biasanya tetap jalan di
Vercel, tapi kalau build-nya error karena ini, ganti ke `bcryptjs` (pure
JavaScript, drop-in replacement, API-nya sama persis):

```bash
npm uninstall bcrypt
npm install bcryptjs
```

Lalu di `lib/users.js`, ganti baris `require('bcrypt')` jadi
`require('bcryptjs')` — tidak ada perubahan lain yang dibutuhkan.
