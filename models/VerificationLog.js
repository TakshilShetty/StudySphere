const mongoose = require('mongoose');
const { VERIFICATION_ACTIONS, VERIFICATION_STATUS } = require('../config/constants');

// Append-only history of every verification decision. A "Senior Verified" badge is only
// shown when the resource points at a "verified" entry here (see utils/serialize.js).
const verificationLogSchema = new mongoose.Schema(
  {
    resource: { type: mongoose.Schema.Types.ObjectId, ref: 'Resource', required: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, // senior, or the uploader for "resubmitted"
    action: { type: String, enum: VERIFICATION_ACTIONS, required: true },
    fromStatus: { type: String, enum: VERIFICATION_STATUS },
    toStatus: { type: String, enum: VERIFICATION_STATUS, required: true },
    comment: { type: String, trim: true, maxlength: 1000, default: '' },
    revision: { type: Number, default: 1 },
    // Snapshot so history still reads correctly if the note is later renamed or deleted.
    resourceTitle: { type: String, default: '' },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

verificationLogSchema.index({ resource: 1, createdAt: -1 });
verificationLogSchema.index({ actor: 1, createdAt: -1 });
verificationLogSchema.index({ action: 1, createdAt: -1 });

module.exports = mongoose.model('VerificationLog', verificationLogSchema);
