const Notification = require('../models/Notification');

/** Creates an in-app notification. Never throws: a failed notification must not fail the action that caused it. */
async function notify({ user, type, title, message = '', resource = null }) {
  try {
    if (!user) return null;
    return await Notification.create({ user, type, title: String(title).slice(0, 160), message: String(message).slice(0, 1200), resource });
  } catch (err) {
    console.error('notification failed:', err.message);
    return null;
  }
}

module.exports = { notify };
