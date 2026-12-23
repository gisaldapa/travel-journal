const mysql = require('mysql2/promise');
const dotenv = require('dotenv');

dotenv.config();

// Membuat connection pool MySQL agar koneksi dapat digunakan ulang secara efisien
const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'travel_journal_db',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  // Mengembalikan tipe DATE sebagai string YYYY-MM-DD agar tidak bergeser karena zona waktu
  dateStrings: true
});

module.exports = pool;
