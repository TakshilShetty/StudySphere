'use strict';
const mongoose = require('mongoose');
const { toKey } = require('../utils/normalize');

/**
 * An academic scheme (regulation year). Schemes are kept strictly separate:
 * a 2022-scheme subject and its 2025-scheme replacement are different records
 * with different course codes, and are never merged (brief §7).
 */
const schemeSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, trim: true, uppercase: true, maxlength: 20 }, // "2025"
    name: { type: String, required: true, trim: true, maxlength: 120 },                               // "2025 Scheme"
    description: { type: String, trim: true, maxlength: 400, default: '' },
    isCurrent: { type: Boolean, default: false },
    sourceUrl: { type: String, trim: true, maxlength: 500, default: '' },
    key: { type: String, required: true, index: true },
  },
  { timestamps: true }
);

schemeSchema.pre('validate', function setKey(next) { this.key = toKey(this.code); next(); });
schemeSchema.index({ isCurrent: -1, code: 1 });

module.exports = mongoose.model('Scheme', schemeSchema);
