'use strict';
const router = require('express').Router();
const c = require('../controllers/searchController');
const { optionalAuth } = require('../middleware/auth');
const { searchLimiter } = require('../middleware/rateLimit');

router.get('/', optionalAuth, searchLimiter, c.search);
router.get('/suggest', optionalAuth, searchLimiter, c.suggest);

module.exports = router;
