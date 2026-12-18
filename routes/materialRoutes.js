'use strict';
const router = require('express').Router();
const c = require('../controllers/materialController');
const e = require('../controllers/engagementController');
const { protect, optionalAuth } = require('../middleware/auth');
const { receiveFile, verifyFile } = require('../middleware/upload');
const { uploadLimiter, writeLimiter } = require('../middleware/rateLimit');

// Static paths first, so "/mine" is not read as an id.
router.get('/upload-checklist', optionalAuth, c.uploadChecklist);
router.get('/mine', protect, c.myUploads);
router.post('/check-duplicate', protect, writeLimiter, c.checkDuplicate);

router.get('/', optionalAuth, c.listMaterials);
router.post('/', protect, uploadLimiter, receiveFile('file'), verifyFile, c.createMaterial);

router.get('/:id', optionalAuth, c.getMaterial);
router.patch('/:id', protect, writeLimiter, receiveFile('file'), verifyFile, c.updateMaterial);
router.delete('/:id', protect, writeLimiter, c.removeMaterial);

router.get('/:id/preview', optionalAuth, c.previewMaterial);
router.get('/:id/download', optionalAuth, c.downloadMaterial);

router.get('/:id/reviews', optionalAuth, e.listReviews);
router.post('/:id/reviews', protect, writeLimiter, e.upsertReview);
router.delete('/:id/reviews', protect, writeLimiter, e.removeReview);
router.post('/:id/bookmark', protect, writeLimiter, e.toggleBookmark);
router.post('/:id/report', protect, writeLimiter, e.reportMaterial);

module.exports = router;
