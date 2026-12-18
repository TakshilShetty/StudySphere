'use strict';
const router = require('express').Router();
const c = require('../controllers/authController');
const { protect } = require('../middleware/auth');
const { authLimiter, writeLimiter } = require('../middleware/rateLimit');

router.post('/register', authLimiter, c.register);
router.post('/login', authLimiter, c.login);
router.post('/logout', protect, c.logout);
router.post('/logout-all', protect, c.logoutAll);
router.get('/me', protect, c.me);
router.patch('/me', protect, writeLimiter, c.updateProfile);
router.put('/preferences', protect, writeLimiter, c.savePreferences);
router.post('/change-password', protect, authLimiter, c.changePassword);

module.exports = router;
