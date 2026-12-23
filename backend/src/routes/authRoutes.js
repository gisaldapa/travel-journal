const express = require('express');
const authMiddleware = require('../middlewares/authMiddleware');
const { register, login, getMe } = require('../controllers/authController');

const router = express.Router();

// Endpoint autentikasi publik
router.post('/register', register);
router.post('/login', login);

// Endpoint profil pengguna yang terproteksi JWT
router.get('/me', authMiddleware, getMe);

module.exports = router;
