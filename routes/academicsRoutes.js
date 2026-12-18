'use strict';
const router = require('express').Router();
const c = require('../controllers/academicsController');
const { protect, optionalAuth } = require('../middleware/auth');

// Public: the catalogue is browsable without an account.
router.get('/bootstrap', optionalAuth, c.bootstrap);
router.get('/groups', optionalAuth, c.listGroups);
router.get('/subjects', optionalAuth, c.listSubjects);
router.get('/my-subjects', protect, c.mySubjects);
router.get('/subjects/:id', optionalAuth, c.getSubject);
router.get('/subjects/:id/units/:unitId', optionalAuth, c.getUnit);

module.exports = router;
