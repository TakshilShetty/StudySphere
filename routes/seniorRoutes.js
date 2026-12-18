'use strict';
const router = require('express').Router();
const c = require('../controllers/seniorController');
const { protect } = require('../middleware/auth');
const { seniorOnly } = require('../middleware/role');
const { writeLimiter } = require('../middleware/rateLimit');

// Every route below requires a real Senior Verifier account. The role is read
// from the database on each request, never from the token or the client.
router.use(protect, seniorOnly);

router.get('/dashboard', c.dashboard);
router.get('/queue', c.queue);
router.get('/history', c.myHistory);
router.get('/materials/:id', c.reviewView);
router.post('/materials/:id/decision', writeLimiter, c.decide);
router.get('/verified-by-me/:materialId', c.verifierInfo);

module.exports = router;
