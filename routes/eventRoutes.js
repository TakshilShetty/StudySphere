'use strict';
const router = require('express').Router();
const { protect } = require('../middleware/auth');
const { subscribe } = require('../utils/events');

/**
 * GET /api/events
 *
 * Server-sent events. An open student dashboard subscribes here and refreshes
 * its counts and badges when a senior acts in a different session, so two
 * browsers stay consistent without polling (brief §11).
 */
router.get('/', protect, (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write(': connected\n\n');

  // This user's own channel, plus the broadcast channel for public counts.
  const unsubscribeUser = subscribe(String(req.user._id), res);
  const unsubscribeAll = subscribe('*', res);

  // A comment every 25 s keeps proxies from closing an idle stream.
  const heartbeat = setInterval(() => {
    try { res.write(': ping\n\n'); } catch { /* closed */ }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    unsubscribeUser();
    unsubscribeAll();
    res.end();
  });
});

module.exports = router;
