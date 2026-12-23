const jwt = require('jsonwebtoken');

/**
 * Middleware autentikasi untuk memverifikasi Bearer JWT pada header Authorization.
 * Jika valid, data payload pengguna dilampirkan ke req.user.
 */
const authMiddleware = (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    // Pastikan header Authorization tersedia dan menggunakan skema Bearer
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'Akses ditolak. Token Bearer tidak ditemukan.'
      });
    }

    const token = authHeader.split(' ')[1];
    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Akses ditolak. Format token tidak valid.'
      });
    }

    if (!process.env.JWT_SECRET) {
      console.error('JWT_SECRET belum dikonfigurasi pada file .env');
      return res.status(500).json({
        success: false,
        message: 'Kesalahan konfigurasi server.'
      });
    }

    // Verifikasi keabsahan dan masa berlaku token JWT
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    req.user = {
      id: decoded.id,
      email: decoded.email,
      name: decoded.name
    };

    return next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        message: 'Token telah kedaluwarsa. Silakan login kembali.'
      });
    }

    return res.status(401).json({
      success: false,
      message: 'Token tidak valid.'
    });
  }
};

module.exports = authMiddleware;
