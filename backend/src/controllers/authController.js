const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SALT_ROUNDS = 10;

/**
 * POST /api/auth/register
 * Mendaftarkan pengguna baru dengan validasi input, cek duplikasi email, dan hash password.
 */
const register = async (req, res) => {
  try {
    const { name, email, password } = req.body || {};

    // Validasi nama wajib diisi
    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Nama wajib diisi.'
      });
    }

    const cleanName = name.trim();
    if (cleanName.length > 100) {
      return res.status(400).json({
        success: false,
        message: 'Nama maksimal 100 karakter.'
      });
    }

    // Validasi format email
    if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
      return res.status(400).json({
        success: false,
        message: 'Format email tidak valid.'
      });
    }

    const cleanEmail = email.trim().toLowerCase();
    if (cleanEmail.length > 100) {
      return res.status(400).json({
        success: false,
        message: 'Email maksimal 100 karakter.'
      });
    }

    // Validasi panjang password minimal 6 karakter
    if (typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password wajib diisi minimal 6 karakter.'
      });
    }

    // Cek apakah email sudah terdaftar menggunakan parameterized query
    const [existingUsers] = await pool.execute(
      'SELECT id FROM users WHERE email = ? LIMIT 1',
      [cleanEmail]
    );

    if (existingUsers.length > 0) {
      return res.status(409).json({
        success: false,
        message: 'Email sudah terdaftar. Silakan gunakan email lain.'
      });
    }

    // Hash password dengan bcrypt sebelum disimpan ke database
    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

    const [result] = await pool.execute(
      'INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)',
      [cleanName, cleanEmail, passwordHash]
    );

    const [newUsers] = await pool.execute(
      'SELECT id, name, email, created_at FROM users WHERE id = ?',
      [result.insertId]
    );

    return res.status(201).json({
      success: true,
      message: 'Registrasi berhasil.',
      data: newUsers[0]
    });
  } catch (error) {
    // Antisipasi race condition untuk constraint UNIQUE email
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        success: false,
        message: 'Email sudah terdaftar. Silakan gunakan email lain.'
      });
    }

    console.error('Error pada register:', error);
    return res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan pada server.'
    });
  }
};

/**
 * POST /api/auth/login
 * Memverifikasi kredensial pengguna dan mengembalikan JWT beserta data profil tanpa password_hash.
 */
const login = async (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) {
      return res.status(400).json({
        success: false,
        message: 'Email dan password wajib diisi.'
      });
    }

    const cleanEmail = email.trim().toLowerCase();

    const [rows] = await pool.execute(
      'SELECT id, name, email, password_hash, created_at FROM users WHERE email = ? LIMIT 1',
      [cleanEmail]
    );

    if (rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: 'Email atau password salah.'
      });
    }

    const user = rows[0];

    // Bandingkan password input dengan hash di database
    const isPasswordValid = await bcrypt.compare(password, user.password_hash);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: 'Email atau password salah.'
      });
    }

    if (!process.env.JWT_SECRET) {
      console.error('JWT_SECRET belum dikonfigurasi pada file .env');
      return res.status(500).json({
        success: false,
        message: 'Kesalahan konfigurasi server.'
      });
    }

    // Buat token JWT untuk autentikasi endpoint terproteksi
    const token = jwt.sign(
      {
        id: user.id,
        email: user.email,
        name: user.name
      },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );

    return res.status(200).json({
      success: true,
      message: 'Login berhasil.',
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        created_at: user.created_at
      }
    });
  } catch (error) {
    console.error('Error pada login:', error);
    return res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan pada server.'
    });
  }
};

/**
 * GET /api/auth/me
 * Mengembalikan profil pengguna yang sedang login tanpa menyertakan password_hash.
 */
const getMe = async (req, res) => {
  try {
    const [rows] = await pool.execute(
      'SELECT id, name, email, created_at FROM users WHERE id = ? LIMIT 1',
      [req.user.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Pengguna tidak ditemukan.'
      });
    }

    return res.status(200).json({
      success: true,
      data: rows[0]
    });
  } catch (error) {
    console.error('Error pada getMe:', error);
    return res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan pada server.'
    });
  }
};

module.exports = {
  register,
  login,
  getMe
};
