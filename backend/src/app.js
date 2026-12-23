const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');

dotenv.config();

const authRoutes = require('./routes/authRoutes');
const tripRoutes = require('./routes/tripRoutes');
const journalRoutes = require('./routes/journalRoutes');

const app = express();

// Middleware global untuk CORS dan parsing body JSON / URL-encoded
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Catatan keamanan: folder uploads/ TIDAK diekspos melalui express.static
// Akses foto hanya melalui endpoint terproteksi GET /api/journals/:id/photo

// Endpoint health check sederhana
app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Travel Journal API berjalan dengan normal.'
  });
});

// Daftarkan seluruh route utama
app.use('/api/auth', authRoutes);
app.use('/api/trips', tripRoutes);
app.use('/api/journals', journalRoutes);

// Handler untuk route yang tidak ditemukan (404)
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Endpoint ${req.method} ${req.originalUrl} tidak ditemukan.`
  });
});

// Global error handler (termasuk error parsing JSON yang tidak valid)
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      success: false,
      message: 'Format JSON pada request body tidak valid.'
    });
  }

  console.error('Unhandled error:', err);
  return res.status(500).json({
    success: false,
    message: 'Terjadi kesalahan internal pada server.'
  });
});

const PORT = process.env.PORT || 3000;

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Travel Journal API berjalan di http://localhost:${PORT}`);
  });
}

module.exports = app;
