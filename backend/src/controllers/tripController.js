const pool = require('../config/db');

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

// Validasi string tanggal berformat YYYY-MM-DD dan benar-benar valid pada kalender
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

// Parse parameter ID menjadi bilangan bulat positif
const parsePositiveInt = (value) => {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    return null;
  }
  return num;
};

// Validasi payload untuk pembuatan dan pembaruan trip
const validateTripPayload = (body = {}) => {
  const { trip_name, destination, start_date, end_date } = body;

  if (typeof trip_name !== 'string' || !trip_name.trim()) {
    return { error: 'trip_name wajib diisi.' };
  }
  if (trip_name.trim().length > 120) {
    return { error: 'trip_name maksimal 120 karakter.' };
  }

  if (typeof destination !== 'string' || !destination.trim()) {
    return { error: 'destination wajib diisi.' };
  }
  if (destination.trim().length > 100) {
    return { error: 'destination maksimal 100 karakter.' };
  }

  if (!isValidDateString(start_date)) {
    return { error: 'start_date wajib diisi dengan format YYYY-MM-DD yang valid.' };
  }

  if (!isValidDateString(end_date)) {
    return { error: 'end_date wajib diisi dengan format YYYY-MM-DD yang valid.' };
  }

  // Pastikan tanggal selesai tidak lebih awal dari tanggal mulai
  if (end_date < start_date) {
    return { error: 'end_date tidak boleh lebih awal dari start_date.' };
  }

  return {
    data: {
      trip_name: trip_name.trim(),
      destination: destination.trim(),
      start_date,
      end_date
    }
  };
};

/**
 * GET /api/trips
 * Mengambil seluruh daftar trip milik pengguna yang sedang login.
 */
const getTrips = async (req, res) => {
  try {
    const [rows] = await pool.execute(
      `SELECT id, user_id, trip_name, destination, start_date, end_date
       FROM trips
       WHERE user_id = ?
       ORDER BY start_date DESC, id DESC`,
      [req.user.id]
    );

    return res.status(200).json({
      success: true,
      data: rows
    });
  } catch (error) {
    console.error('Error pada getTrips:', error);
    return res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan pada server.'
    });
  }
};

/**
 * POST /api/trips
 * Menambahkan trip baru milik req.user.id.
 */
const createTrip = async (req, res) => {
  try {
    const validation = validateTripPayload(req.body);
    if (validation.error) {
      return res.status(400).json({
        success: false,
        message: validation.error
      });
    }

    const { trip_name, destination, start_date, end_date } = validation.data;

    const [result] = await pool.execute(
      `INSERT INTO trips (user_id, trip_name, destination, start_date, end_date)
       VALUES (?, ?, ?, ?, ?)`,
      [req.user.id, trip_name, destination, start_date, end_date]
    );

    const [createdRows] = await pool.execute(
      'SELECT id, user_id, trip_name, destination, start_date, end_date FROM trips WHERE id = ?',
      [result.insertId]
    );

    return res.status(201).json({
      success: true,
      message: 'Trip berhasil dibuat.',
      data: createdRows[0]
    });
  } catch (error) {
    console.error('Error pada createTrip:', error);
    return res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan pada server.'
    });
  }
};

/**
 * PUT /api/trips/:id
 * Memperbarui trip setelah memvalidasi kepemilikan req.user.id.
 */
const updateTrip = async (req, res) => {
  try {
    const tripId = parsePositiveInt(req.params.id);
    if (!tripId) {
      return res.status(400).json({
        success: false,
        message: 'ID trip tidak valid.'
      });
    }

    const [existingRows] = await pool.execute(
      'SELECT id, user_id FROM trips WHERE id = ? LIMIT 1',
      [tripId]
    );

    if (existingRows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Trip tidak ditemukan.'
      });
    }

    // Tolak jika trip bukan milik pengguna yang sedang login
    if (existingRows[0].user_id !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'Anda tidak memiliki izin untuk mengubah trip ini.'
      });
    }

    const validation = validateTripPayload(req.body);
    if (validation.error) {
      return res.status(400).json({
        success: false,
        message: validation.error
      });
    }

    const { trip_name, destination, start_date, end_date } = validation.data;

    await pool.execute(
      `UPDATE trips
       SET trip_name = ?, destination = ?, start_date = ?, end_date = ?
       WHERE id = ? AND user_id = ?`,
      [trip_name, destination, start_date, end_date, tripId, req.user.id]
    );

    const [updatedRows] = await pool.execute(
      'SELECT id, user_id, trip_name, destination, start_date, end_date FROM trips WHERE id = ?',
      [tripId]
    );

    return res.status(200).json({
      success: true,
      message: 'Trip berhasil diperbarui.',
      data: updatedRows[0]
    });
  } catch (error) {
    console.error('Error pada updateTrip:', error);
    return res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan pada server.'
    });
  }
};

/**
 * DELETE /api/trips/:id
 * Menghapus trip setelah memvalidasi kepemilikan req.user.id.
 */
const deleteTrip = async (req, res) => {
  try {
    const tripId = parsePositiveInt(req.params.id);
    if (!tripId) {
      return res.status(400).json({
        success: false,
        message: 'ID trip tidak valid.'
      });
    }

    const [existingRows] = await pool.execute(
      'SELECT id, user_id FROM trips WHERE id = ? LIMIT 1',
      [tripId]
    );

    if (existingRows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Trip tidak ditemukan.'
      });
    }

    // Tolak jika trip bukan milik pengguna yang sedang login
    if (existingRows[0].user_id !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'Anda tidak memiliki izin untuk menghapus trip ini.'
      });
    }

    await pool.execute(
      'DELETE FROM trips WHERE id = ? AND user_id = ?',
      [tripId, req.user.id]
    );

    return res.status(200).json({
      success: true,
      message: 'Trip berhasil dihapus.'
    });
  } catch (error) {
    console.error('Error pada deleteTrip:', error);
    return res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan pada server.'
    });
  }
};

module.exports = {
  getTrips,
  createTrip,
  updateTrip,
  deleteTrip
};
