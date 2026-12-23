const express = require('express');
const authMiddleware = require('../middlewares/authMiddleware');
const { uploadJournalPhotoMiddleware } = require('../middlewares/uploadMiddleware');
const {
  verifyJournalOwnership,
  getJournals,
  createJournal,
  getJournalById,
  updateJournal,
  deleteJournal,
  uploadJournalPhoto,
  getJournalPhoto
} = require('../controllers/journalController');

const router = express.Router();

// Seluruh endpoint journals wajib menggunakan autentikasi JWT
router.use(authMiddleware);

router.get('/', getJournals);
router.post('/', createJournal);
router.get('/:id', getJournalById);
router.put('/:id', updateJournal);
router.delete('/:id', deleteJournal);

// Unggah foto: validasi kepemilikan jurnal dulu sebelum Multer menyimpan file ke disk
router.post(
  '/:id/photo',
  verifyJournalOwnership,
  uploadJournalPhotoMiddleware,
  uploadJournalPhoto
);

// Akses foto terproteksi JWT dengan validasi kepemilikan jurnal
router.get('/:id/photo', getJournalPhoto);

module.exports = router;
