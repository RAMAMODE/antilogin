// server.js
// Entry point untuk jalan LOKAL atau di VPS biasa (bukan Vercel).
// Di Vercel, yang dipakai adalah api/index.js, bukan file ini.

const app = require('./app');

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Web server jalan di http://localhost:${PORT}`);
});
