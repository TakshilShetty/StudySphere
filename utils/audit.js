'use strict';
const { AuditLog } = require('../models');

/** Records a security-relevant action. Never throws into the request path. */
async function audit(req, action, { targetType = '', targetId = '', detail = {} } = {}) {
  try {
    await AuditLog.create({
      actor: req?.user?._id || null,
      actorEmail: req?.user?.email || '',
      action,
      targetType,
      targetId: String(targetId || ''),
      detail,
      ip: req?.ip || '',
    });
  } catch (err) {
    console.error('[audit] could not record', action, '-', err.message);
  }
}

module.exports = { audit };
