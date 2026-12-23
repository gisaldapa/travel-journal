const fs = require('fs');
const path = require('path');
const pool = require('../config/db');
const { UPLOADS_DIR } = require('../middlewares/uploadMiddleware');

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

// Validasi format tanggal YYYY-MM-DD dan keabsahan kalender
const isValidDateString = (value) => {
  if (typeof value !== 'string' || !DATE_REGEX.test(value)) {
    return false;
  }
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
};

// Parse ID numerik positif
const parsePositiveInt = (value) => {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    return null;
  }
  return num;
};

// Validasi koordinat opsional (latitude / longitude)
const parseOptionalCoordinate = (value, min, max, fieldName) => {
  if (value === undefined || value === null || value === '') {
    return { value: null };
  }

  const num = Number(value);
  if (Number.isNaN(num) || num < min || num > max) {
    return {
      error: `${fieldName} harus berupa angka antara ${min} sampai ${max}.`
    };
  }

  return { value: num };
};

// Hapus file foto secara aman dari folder uploads tanpa risiko path traversal
const deletePhotoFileSafely = async (photoPath) => {
  if (!photoPath) return;

  const safeFilename = path.basename(photoPath);
  const fullPath = path.join(UPLOADS_DIR, safeFilename);

  try {
    await fs.promises.unlink(fullPath);
  } catch (error) {
    // Abaikan jika file memang sudah tidak ada di disk
    if (error.code !== 'ENOENT') {
      console.error('Gagal menghapus file foto lama:', error);
    }
  }
};

// Validasi bahwa trip_id yang dikirim benar-benar ada dan milik pengguna saat ini
const validateTripOwnership = async (tripIdRaw, userId) => {
  if (tripIdRaw === null || tripIdRaw === '') {
    return { tripId: null };
  }

  const tripId = parsePositiveInt(tripIdRaw);
  if (!tripId) {
    return {
      status: 400,
      message: 'trip_id harus berupa angka bulat positif.'
    };
  }

  const [trips] = await pool.execute(
    'SELECT id, user_id FROM trips WHERE id = ? LIMIT 1',
    [tripId]
  );

  if (trips.length === 0) {
    return {
      status: 404,
      message: 'Trip tidak ditemukan.'
    };
  }

  if (trips[0].user_id !== userId) {
    return {
      status: 403,
      message: 'Anda tidak memiliki akses ke trip tersebut.'
    };
  }

  return { tripId };
};

// Validasi field wajib dan opsional pada payload jurnal
const validateJournalPayload = (body = {}) => {
  const { title, story, visit_date, location_name, latitude, longitude } = body;

  if (typeof title !== 'string' || !title.trim()) {
    return { error: 'title wajib diisi.' };
  }
  if (title.trim().length > 150) {
    return { error: 'title maksimal 150 karakter.' };
  }

  if (typeof story !== 'string' || !story.trim()) {
    return { error: 'story wajib diisi.' };
  }

  if (!isValidDateString(visit_date)) {
    return { error: 'visit_date wajib diisi dengan format YYYY-MM-DD yang valid.' };
  }

  if (typeof location_name !== 'string' || !location_name.trim()) {
    return { error: 'location_name wajib diisi.' };
  }
  if (location_name.trim().length > 200) {
    return { error: 'location_name maksimal 200 karakter.' };
  }

  const latResult = parseOptionalCoordinate(latitude, -90, 90, 'latitude');
  if (latResult.error) {
    return { error: latResult.error };
  }

  const lngResult = parseOptionalCoordinate(longitude, -180, 180, 'longitude');
  if (lngResult.error) {
    return { error: lngResult.error };
  }

  return {
    data: {
      title: title.trim(),
      story: story.trim(),
      visit_date,
      location_name: location_name.trim(),
      latitude: latResult.value,
      longitude: lngResult.value
    }
  };
};

/**
 * Middleware bantu untuk memvalidasi keberadaan dan kepemilikan jurnal
 * sebelum Multer memproses file unggahan ke disk.
 */
const verifyJournalOwnership = async (req, res, next) => {
  try {
    const journalId = parsePositiveInt(req.params.id);
    if (!journalId) {
      return res.status(400).json({
        success: false,
        message: 'ID jurnal tidak valid.'
      });
    }

    const [rows] = await pool.execute(
      'SELECT * FROM journals WHERE id = ? LIMIT 1',
      [journalId]
    );

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Jurnal tidak ditemukan.'
      });
    }

    if (rows[0].user_id !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'Anda tidak memiliki izin untuk mengakses jurnal ini.'
      });
    }

    req.journal = rows[0];
    return next();
  } catch (error) {
    console.error('Error pada verifyJournalOwnership:', error);
    return res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan pada server.'
    });
  }
};

/**
 * GET /api/journals
 * Mengambil seluruh jurnal milik req.user.id dengan dukungan filter ?search= dan ?trip_id=.
 */
const getJournals = async (req, res) => {
  try {
    const { search, trip_id } = req.query;

    let query = `
      SELECT j.id, j.user_id, j.trip_id, t.trip_name, j.title, j.story,
             j.visit_date, j.location_name, j.latitude, j.longitude,
             j.photo_path, j.created_at
      FROM journals j
      LEFT JOIN trips t ON j.trip_id = t.id
      WHERE j.user_id = ?
    `;
    const params = [req.user.id];

    // Filter pencarian berdasarkan judul atau nama lokasi
    if (typeof search === 'string' && search.trim()) {
      const keyword = `%${search.trim()}%`;
      query += ' AND (j.title LIKE ? OR j.location_name LIKE ?)';
      params.push(keyword, keyword);
    }

    // Filter berdasarkan trip_id jika dikirim
    if (trip_id !== undefined && trip_id !== '') {
      const parsedTripId = parsePositiveInt(trip_id);
      if (!parsedTripId) {
        return res.status(400).json({
          success: false,
          message: 'Query parameter trip_id harus berupa angka bulat positif.'
        });
      }
      query += ' AND j.trip_id = ?';
      params.push(parsedTripId);
    }

    query += ' ORDER BY j.visit_date DESC, j.id DESC';

    const [rows] = await pool.execute(query, params);

    return res.status(200).json({
      success: true,
      data: rows
    });
  } catch (error) {
    console.error('Error pada getJournals:', error);
    return res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan pada server.'
    });
  }
};

/**
 * POST /api/journals
 * Menambahkan jurnal baru milik req.user.id dan memvalidasi kepemilikan trip_id bila disertakan.
 */
const createJournal = async (req, res) => {
  try {
    const validation = validateJournalPayload(req.body);
    if (validation.error) {
      return res.status(400).json({
        success: false,
        message: validation.error
      });
    }

    let validatedTripId = null;
    if (req.body.trip_id !== undefined && req.body.trip_id !== null && req.body.trip_id !== '') {
      const tripCheck = await validateTripOwnership(req.body.trip_id, req.user.id);
      if (tripCheck.status) {
        return res.status(tripCheck.status).json({
          success: false,
          message: tripCheck.message
        });
      }
      validatedTripId = tripCheck.tripId;
    }

    const { title, story, visit_date, location_name, latitude, longitude } = validation.data;

    const [result] = await pool.execute(
      `INSERT INTO journals
        (user_id, trip_id, title, story, visit_date, location_name, latitude, longitude)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.user.id,
        validatedTripId,
        title,
        story,
        visit_date,
        location_name,
        latitude,
        longitude
      ]
    );

    const [createdRows] = await pool.execute(
      `SELECT j.id, j.user_id, j.trip_id, t.trip_name, j.title, j.story,
              j.visit_date, j.location_name, j.latitude, j.longitude,
              j.photo_path, j.created_at
       FROM journals j
       LEFT JOIN trips t ON j.trip_id = t.id
       WHERE j.id = ?`,
      [result.insertId]
    );

    return res.status(201).json({
      success: true,
      message: 'Jurnal berhasil dibuat.',
      data: createdRows[0]
    });
  } catch (error) {
    console.error('Error pada createJournal:', error);
    return res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan pada server.'
    });
  }
};

/**
 * GET /api/journals/:id
 * Mengambil detail jurnal dengan validasi kepemilikan (403 jika milik user lain, 404 jika tidak ada).
 */
const getJournalById = async (req, res) => {
  try {
    const journalId = parsePositiveInt(req.params.id);
    if (!journalId) {
      return res.status(400).json({
        success: false,
        message: 'ID jurnal tidak valid.'
      });
    }

    const [rows] = await pool.execute(
      `SELECT j.id, j.user_id, j.trip_id, t.trip_name, j.title, j.story,
              j.visit_date, j.location_name, j.latitude, j.longitude,
              j.photo_path, j.created_at
       FROM journals j
       LEFT JOIN trips t ON j.trip_id = t.id
       WHERE j.id = ?
       LIMIT 1`,
      [journalId]
    );

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Jurnal tidak ditemukan.'
      });
    }

    if (rows[0].user_id !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'Anda tidak memiliki izin untuk mengakses jurnal ini.'
      });
    }

    return res.status(200).json({
      success: true,
      data: rows[0]
    });
  } catch (error) {
    console.error('Error pada getJournalById:', error);
    return res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan pada server.'
    });
  }
};

/**
 * PUT /api/journals/:id
 * Mengubah jurnal setelah memvalidasi kepemilikan jurnal dan kepemilikan trip_id jika diubah.
 */
const updateJournal = async (req, res) => {
  try {
    const journalId = parsePositiveInt(req.params.id);
    if (!journalId) {
      return res.status(400).json({
        success: false,
        message: 'ID jurnal tidak valid.'
      });
    }

    const [existingRows] = await pool.execute(
      'SELECT * FROM journals WHERE id = ? LIMIT 1',
      [journalId]
    );

    if (existingRows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Jurnal tidak ditemukan.'
      });
    }

    const existingJournal = existingRows[0];
    if (existingJournal.user_id !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'Anda tidak memiliki izin untuk mengubah jurnal ini.'
      });
    }

    const validation = validateJournalPayload(req.body);
    if (validation.error) {
      return res.status(400).json({
        success: false,
        message: validation.error
      });
    }

    // Jika trip_id dikirim pada body, validasi kepemilikannya; jika tidak dikirim, pertahankan nilai lama
    let updatedTripId = existingJournal.trip_id;
    if (Object.prototype.hasOwnProperty.call(req.body, 'trip_id')) {
      const tripCheck = await validateTripOwnership(req.body.trip_id, req.user.id);
      if (tripCheck.status) {
        return res.status(tripCheck.status).json({
          success: false,
          message: tripCheck.message
        });
      }
      updatedTripId = tripCheck.tripId;
    }

    const { title, story, visit_date, location_name, latitude, longitude } = validation.data;

    await pool.execute(
      `UPDATE journals
       SET trip_id = ?, title = ?, story = ?, visit_date = ?,
           location_name = ?, latitude = ?, longitude = ?
       WHERE id = ? AND user_id = ?`,
      [
        updatedTripId,
        title,
        story,
        visit_date,
        location_name,
        latitude,
        longitude,
        journalId,
        req.user.id
      ]
    );

    const [updatedRows] = await pool.execute(
      `SELECT j.id, j.user_id, j.trip_id, t.trip_name, j.title, j.story,
              j.visit_date, j.location_name, j.latitude, j.longitude,
              j.photo_path, j.created_at
       FROM journals j
       LEFT JOIN trips t ON j.trip_id = t.id
       WHERE j.id = ?`,
      [journalId]
    );

    return res.status(200).json({
      success: true,
      message: 'Jurnal berhasil diperbarui.',
      data: updatedRows[0]
    });
  } catch (error) {
    console.error('Error pada updateJournal:', error);
    return res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan pada server.'
    });
  }
};

/**
 * DELETE /api/journals/:id
 * Menghapus jurnal milik req.user.id beserta file foto lamanya di folder uploads/ jika ada.
 */
const deleteJournal = async (req, res) => {
  try {
    const journalId = parsePositiveInt(req.params.id);
    if (!journalId) {
      return res.status(400).json({
        success: false,
        message: 'ID jurnal tidak valid.'
      });
    }

    const [existingRows] = await pool.execute(
      'SELECT id, user_id, photo_path FROM journals WHERE id = ? LIMIT 1',
      [journalId]
    );

    if (existingRows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Jurnal tidak ditemukan.'
      });
    }

    const existingJournal = existingRows[0];
    if (existingJournal.user_id !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'Anda tidak memiliki izin untuk menghapus jurnal ini.'
      });
    }

    await pool.execute(
      'DELETE FROM journals WHERE id = ? AND user_id = ?',
      [journalId, req.user.id]
    );

    // Bersihkan file foto fisik jika jurnal sebelumnya memiliki foto
    if (existingJournal.photo_path) {
      await deletePhotoFileSafely(existingJournal.photo_path);
    }

    return res.status(200).json({
      success: true,
      message: 'Jurnal berhasil dihapus.'
    });
  } catch (error) {
    console.error('Error pada deleteJournal:', error);
    return res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan pada server.'
    });
  }
};

/**
 * POST /api/journals/:id/photo
 * Memperbarui photo_path jurnal di database setelah validasi kepemilikan & unggah Multer.
 */
const uploadJournalPhoto = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'File foto wajib diunggah menggunakan field "photo".'
      });
    }

    const journal = req.journal;
    const newPhotoPath = `uploads/${req.file.filename}`;

    try {
      await pool.execute(
        'UPDATE journals SET photo_path = ? WHERE id = ? AND user_id = ?',
        [newPhotoPath, journal.id, req.user.id]
      );
    } catch (dbError) {
      // Hapus file yang baru saja diunggah jika pembaruan database gagal
      await deletePhotoFileSafely(newPhotoPath);
      throw dbError;
    }

    // Hapus file foto lama setelah database berhasil diperbarui
    if (journal.photo_path && journal.photo_path !== newPhotoPath) {
      await deletePhotoFileSafely(journal.photo_path);
    }

    const [updatedRows] = await pool.execute(
      `SELECT j.id, j.user_id, j.trip_id, t.trip_name, j.title, j.story,
              j.visit_date, j.location_name, j.latitude, j.longitude,
              j.photo_path, j.created_at
       FROM journals j
       LEFT JOIN trips t ON j.trip_id = t.id
       WHERE j.id = ?`,
      [journal.id]
    );

    return res.status(200).json({
      success: true,
      message: 'Foto jurnal berhasil diunggah.',
      data: updatedRows[0]
    });
  } catch (error) {
    console.error('Error pada uploadJournalPhoto:', error);
    return res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan pada server.'
    });
  }
};

/**
 * GET /api/journals/:id/photo
 * Mengirimkan file foto jurnal secara aman setelah memvalidasi JWT dan kepemilikan jurnal.
 */
const getJournalPhoto = async (req, res) => {
  try {
    const journalId = parsePositiveInt(req.params.id);
    if (!journalId) {
      return res.status(400).json({
        success: false,
        message: 'ID jurnal tidak valid.'
      });
    }

    const [rows] = await pool.execute(
      'SELECT id, user_id, photo_path FROM journals WHERE id = ? LIMIT 1',
      [journalId]
    );

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Jurnal tidak ditemukan.'
      });
    }

    const journal = rows[0];
    if (journal.user_id !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'Anda tidak memiliki izin untuk mengakses foto jurnal ini.'
      });
    }

    if (!journal.photo_path) {
      return res.status(404).json({
        success: false,
        message: 'Jurnal ini belum memiliki foto.'
      });
    }

    // Gunakan path.basename agar path selalu berada di dalam direktori uploads
    const safeFilename = path.basename(journal.photo_path);
    const filePath = path.join(UPLOADS_DIR, safeFilename);

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({
        success: false,
        message: 'File foto tidak ditemukan di server.'
      });
    }

    return res.sendFile(filePath);
  } catch (error) {
    console.error('Error pada getJournalPhoto:', error);
    return res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan pada server.'
    });
  }
};

module.exports = {
  verifyJournalOwnership,
  getJournals,
  createJournal,
  getJournalById,
  updateJournal,
  deleteJournal,
  uploadJournalPhoto,
  getJournalPhoto
};
