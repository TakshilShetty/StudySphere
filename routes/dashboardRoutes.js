'use strict';
const router = require('express').Router();
const c = require('../controllers/dashboardController');
const { protect, optionalAuth } = require('../middleware/auth');

router.get('/', protect, c.studentDashboard);
router.get('/recommendations', protect, c.recommendations);
router.get('/coverage', optionalAuth, c.coverage);
router.get('/leaderboard', optionalAuth, c.leaderboard);

module.exports = router;
