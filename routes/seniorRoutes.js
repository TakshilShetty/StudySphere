const router = require('express').Router();
const ctrl = require('../controllers/seniorController');
const { protect } = require('../middleware/auth');
const { seniorOnly } = require('../middleware/role');
const { validate, idParam, pageQuery } = require('../middleware/validate');
const { verifyLimiter } = require('../middleware/rateLimit');
const { CATEGORY_VALUES, VERIFICATION_STATUS, VERIFICATION_ACTIONS } = require('../config/constants');

// Every senior route: valid token + account loaded from the database + role "senior".
// Students (and the browser's idea of the role) can never reach these handlers.
router.use(protect, seniorOnly);

router.get('/me', ctrl.me);
router.get('/overview', ctrl.overview);
router.get('/queue/subjects', ctrl.listSubjectsInQueue);
router.get(
  '/queue',
  validate({
    query: {
      status: { type: 'string', enum: VERIFICATION_STATUS, default: 'pending' },
      q: { type: 'string', max: 100 },
      subjectId: { type: 'objectId' },
      category: { type: 'string', enum: CATEGORY_VALUES },
      semester: { type: 'int', min: 1, max: 12 },
      sort: { type: 'string', enum: ['oldest', 'newest', 'updated'], default: 'oldest' },
      ...pageQuery,
    },
  }),
  ctrl.queue
);
router.get('/history', validate({ query: { action: { type: 'string', enum: VERIFICATION_ACTIONS }, scope: { type: 'string', enum: ['mine', 'all'], default: 'mine' }, ...pageQuery } }), ctrl.history);
router.get('/resources/:id', validate({ params: idParam() }), ctrl.getForReview);

router.post('/resources/:id/verify', verifyLimiter, validate({ params: idParam(), body: { comment: { type: 'string', max: 1000, label: 'Comment' } } }), ctrl.verify);
router.post(
  '/resources/:id/reject',
  verifyLimiter,
  validate({ params: idParam(), body: { comment: { type: 'string', required: true, min: 10, max: 1000, label: 'Rejection reason', message: 'Please give a reason for rejecting this note' } } }),
  ctrl.reject
);
router.post(
  '/resources/:id/request-changes',
  verifyLimiter,
  validate({ params: idParam(), body: { comment: { type: 'string', required: true, min: 10, max: 1000, label: 'Requested changes', message: 'Describe what the student should change' } } }),
  ctrl.requestChanges
);

module.exports = router;
