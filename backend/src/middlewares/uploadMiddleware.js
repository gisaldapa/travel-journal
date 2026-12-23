const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

// Lokasi direktori penyimpanan foto lokal (tidak diekspos secara publik)
const UPLOADS_DIR = path.resolve(__dirname, '../../uploads');

// Pastikan folder uploads tersedia
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

// Daftar ekstensi dan MIME type gambar yang diizinkan
const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png']);
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png']);
const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024; // 2MB

// Konfigurasi penyimpanan Multer pada disk dengan nama file acak yang aman
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const randomSuffix = crypto.randomBytes(6).toString('hex');
    const journalId = req.params.id || 'journal';
    cb(null, `journal-${journalId}-${Date.now()}-${randomSuffix}${ext}`);
  }
});

// Validasi tipe file hanya .jpg, .jpeg, dan .png
const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const isValidExt = ALLOWED_EXTENSIONS.has(ext);
  const isValidMime = ALLOWED_MIME_TYPES.has(file.mimetype);

  if (!isValidExt || !isValidMime) {
    const err = new Error('Format file tidak didukung. Hanya file .jpg, .jpeg, dan .png yang diperbolehkan.');
    err.code = 'INVALID_FILE_TYPE';
    return cb(err, false);
  }

  return cb(null, true);
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1
  }
});

/**
 * Wrapper middleware Multer untuk menangani error unggahan secara rapi dalam format JSON (HTTP 400).
 */
const uploadJournalPhotoMiddleware = (req, res, next) => {
  upload.single('photo')(req, res, (err) => {
    if (!err) {
      return next();
    }

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          success: false,
          message: 'Ukuran file melebihi batas maksimal 2MB.'
        });
      }

      if (err.code === 'LIMIT_UNEXPECTED_FILE') {
        return res.status(400).json({
          success: false,
          message: 'Nama field file tidak valid. Gunakan field "photo".'
        });
      }

      return res.status(400).json({
        success: false,
        message: `Gagal mengunggah file: ${err.message}`
      });
    }

    if (err.code === 'INVALID_FILE_TYPE') {
      return res.status(400).json({
        success: false,
        message: err.message
      });
    }

    return res.status(400).json({
      success: false,
      message: 'Terjadi kesalahan saat memproses file unggahan.'
    });
  });
};

module.exports = {
  UPLOADS_DIR,
  uploadJournalPhotoMiddleware
};
