'use strict';
const router = require('express').Router();
const c = require('../controllers/engagementController');
const { protect } = require('../middleware/auth');
const { writeLimiter } = require('../middleware/rateLimit');

router.get('/bookmarks', protect, c.listBookmarks);
router.get('/notifications', protect, c.listNotifications);
router.post('/notifications/read', protect, writeLimiter, c.markRead);

module.exports = router;
