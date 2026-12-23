const express = require('express');
const authMiddleware = require('../middlewares/authMiddleware');
const {
  getTrips,
  createTrip,
  updateTrip,
  deleteTrip
} = require('../controllers/tripController');

const router = express.Router();

// Seluruh endpoint trips wajib menggunakan autentikasi JWT
router.use(authMiddleware);

router.get('/', getTrips);
router.post('/', createTrip);
router.put('/:id', updateTrip);
router.delete('/:id', deleteTrip);

module.exports = router;
