const router = require('express').Router();
const ctrl = require('../controllers/notificationController');
const { protect } = require('../middleware/auth');
const { validate, idParam, pageQuery } = require('../middleware/validate');

// Users only ever see and change their own notifications (every query is scoped to req.user).
router.use(protect);
router.get('/', validate({ query: { unread: { type: 'boolean' }, ...pageQuery, limit: { type: 'int', min: 1, max: 50, default: 20 } } }), ctrl.list);
router.get('/unread-count', ctrl.unreadCount);
router.patch('/read-all', ctrl.markAllRead);
router.patch('/:id/read', validate({ params: idParam(), body: { read: { type: 'boolean' } } }), ctrl.markRead);
router.delete('/:id', validate({ params: idParam() }), ctrl.remove);

module.exports = router;
