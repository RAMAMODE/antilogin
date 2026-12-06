// app.js
//
// Express app di-definisikan di sini TANPA app.listen(), supaya file yang
// sama bisa dipakai dua cara:
//   - server.js (lokal/VPS)  -> panggil app.listen(PORT)
//   - api/index.js (Vercel)  -> export app langsung sebagai serverless function

require('dotenv').config();

const path = require('path');
const express = require('express');
const helmet = require('helmet');
const session = require('express-session');
const MongoStore = require('connect-mongo');

const { clientPromise } = require('./lib/mongo');
const authRoutes = require('./routes/authRoutes');

if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 16) {
  throw new Error(
    'SESSION_SECRET belum diset / terlalu pendek. Isi .env dulu (lihat .env.example).'
  );
}

const app = express();
const isProd = process.env.NODE_ENV === 'production';

// Vercel (dan kebanyakan hosting lain) menaruh app di belakang proxy/CDN.
// Ini bikin req.ip dan req.secure terbaca dari header X-Forwarded-* dengan benar.
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        scriptSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
      },
    },
  })
);

app.use(express.urlencoded({ extended: false, limit: '10kb' }));
app.use(express.static(path.join(__dirname, 'public')));

app.use(
  session({
    store: MongoStore.create({
      clientPromise,
      collectionName: 'sessions',
      ttl: 60 * 60 * 8, // 8 jam, dalam detik - samakan dengan cookie.maxAge
      autoRemove: 'native', // pakai TTL index Mongo, bukan cron manual
    }),
    name: 'sid', // jangan pakai nama default "connect.sid" (hindari fingerprinting)
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.COOKIE_SECURE === 'true',
      maxAge: 1000 * 60 * 60 * 8, // 8 jam
    },
  })
);

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use('/', authRoutes);

// 404
app.use((req, res) => {
  res.status(404).render('error', {
    title: 'Halaman tidak ditemukan',
    message: 'Halaman yang kamu cari tidak ada.',
  });
});

// Error handler terakhir - JANGAN pernah kirim stack trace ke client.
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).render('error', {
    title: 'Terjadi kesalahan',
    message: 'Ada yang salah di server. Coba lagi nanti.',
  });
});

if (!isProd) {
  // Cuma pengingat di log lokal, bukan sesuatu yang dikirim ke client.
  console.log('NODE_ENV bukan "production".');
}

module.exports = app;
