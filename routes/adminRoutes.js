'use strict';
const router = require('express').Router();
const c = require('../controllers/adminController');
const { protect } = require('../middleware/auth');
const { adminOnly } = require('../middleware/role');
const { writeLimiter } = require('../middleware/rateLimit');

router.use(protect, adminOnly);

router.get('/overview', c.overview);
router.get('/users', c.listUsers);
router.post('/seniors', writeLimiter, c.createSenior);
router.patch('/users/:id', writeLimiter, c.updateUser);
router.post('/subjects', writeLimiter, c.createSubject);
router.patch('/subjects/:id', writeLimiter, c.updateSubject);
router.get('/reports', c.listReports);
router.patch('/reports/:id', writeLimiter, c.resolveReport);
router.patch('/materials/:id/moderation', writeLimiter, c.moderateMaterial);
router.get('/audit', c.listAudit);
router.get('/verification-history', c.verificationHistory);

module.exports = router;
