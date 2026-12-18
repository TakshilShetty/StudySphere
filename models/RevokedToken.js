'use strict';
const mongoose = require('mongoose');

/**
 * Explicit logout revocation (brief §16). A token's unique id (jti) is stored
 * until it would have expired anyway, then MongoDB removes it automatically.
 */
const revokedTokenSchema = new mongoose.Schema(
  {
    jti: { type: String, required: true, unique: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    /** TTL anchor: the document disappears once the token is past its own expiry. */
    expiresAt: { type: Date, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

revokedTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
revokedTokenSchema.index({ user: 1 });

module.exports = mongoose.model('RevokedToken', revokedTokenSchema);
