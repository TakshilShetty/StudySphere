'use strict';
const mongoose = require('mongoose');
const { VERIFICATION_ACTIONS, VERIFICATION_STATUS } = require('../config/constants');

/**
 * Append-only history of every verification decision (brief §10).
 * Nothing in this collection is ever updated or deleted by the application.
 */
const verificationRecordSchema = new mongoose.Schema(
  {
    material: { type: mongoose.Schema.Types.ObjectId, ref: 'Material', required: true },
    /** The senior who decided, or the uploader for a 'resubmitted' entry. */
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    actorName: { type: String, default: '' },
    actorRole: { type: String, default: '' },
    action: { type: String, enum: VERIFICATION_ACTIONS, required: true },
    fromStatus: { type: String, enum: VERIFICATION_STATUS, default: null },
    toStatus: { type: String, enum: VERIFICATION_STATUS, required: true },
    comment: { type: String, trim: true, maxlength: 1200, default: '' },
    revision: { type: Number, default: 1, min: 1 },
    /** Snapshot so history still reads correctly after a rename or deletion. */
    materialTitle: { type: String, default: '' },
    subjectName: { type: String, default: '' },
    unitNumber: { type: Number, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

verificationRecordSchema.index({ material: 1, createdAt: -1 });
verificationRecordSchema.index({ actor: 1, createdAt: -1 });
verificationRecordSchema.index({ action: 1, createdAt: -1 });

// Block edits and deletes at the model layer: history is immutable.
function blockMutation(next) { next(new Error('Verification history is append-only')); }
verificationRecordSchema.pre('findOneAndUpdate', blockMutation);
verificationRecordSchema.pre('updateOne', blockMutation);
verificationRecordSchema.pre('updateMany', blockMutation);
verificationRecordSchema.pre('deleteOne', blockMutation);
verificationRecordSchema.pre('deleteMany', blockMutation);

module.exports = mongoose.model('VerificationRecord', verificationRecordSchema);
