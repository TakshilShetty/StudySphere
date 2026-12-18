'use strict';
const mongoose = require('mongoose');

/** Security-relevant actions: role changes, provisioning, deletions, moderation. */
const auditLogSchema = new mongoose.Schema(
  {
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    actorEmail: { type: String, default: '' },
    action: { type: String, required: true, maxlength: 80 },
    targetType: { type: String, maxlength: 40, default: '' },
    targetId: { type: String, maxlength: 40, default: '' },
    detail: { type: mongoose.Schema.Types.Mixed, default: {} },
    ip: { type: String, maxlength: 64, default: '' },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ actor: 1, createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });

module.exports = mongoose.model('AuditLog', auditLogSchema);
