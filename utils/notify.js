'use strict';
const { Notification } = require('../models');
const { publish } = require('./events');

/** Creates a notification and pushes it to any live session of that user. */
async function notify(userId, { type, title, body = '', material = null, link = '' }) {
  if (!userId) return null;
  const doc = await Notification.create({ user: userId, type, title, body, material, link });
  publish(String(userId), { kind: 'notification', id: String(doc._id), type, title, body, link });
  return doc;
}

/** Tells every senior that the queue changed, without naming the uploader. */
async function notifySeniorQueue(seniorIds = [], { title, body = '', link = '/senior/queue' }) {
  await Promise.all(seniorIds.map((id) => notify(id, { type: 'senior_queue', title, body, link })));
}

module.exports = { notify, notifySeniorQueue };
