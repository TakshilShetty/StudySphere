'use strict';
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { ROLES, badgeFor, YEARS_OF_STUDY } = require('../config/constants');

/**
 * Saved academic preference (brief §5). A second-year CS Cluster student in
 * Semester 3 sees those subjects on every return visit. Browsing another
 * selection does not overwrite this default.
 */
const preferenceSchema = new mongoose.Schema(
  {
    scheme: { type: mongoose.Schema.Types.ObjectId, ref: 'Scheme', default: null },
    yearOfStudy: { type: Number, enum: [...YEARS_OF_STUDY, null], default: null },
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicGroup', default: null },
    semester: { type: Number, min: 1, max: 8, default: null },
    /** Chosen elective subjects (ESC / PLC / ETC / Kannada / basket). */
    electives: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Subject' }], default: [] },
    completedSetup: { type: Boolean, default: false },
    updatedAt: { type: Date, default: null },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Name is required'], trim: true, minlength: 2, maxlength: 60 },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, 'Please provide a valid email address'],
    },
    /** bcrypt hash only. Never selected unless explicitly requested. */
    passwordHash: { type: String, required: true, select: false },
    /**
     * Role is read from the database on every request, never from the token or
     * the client. Public registration can only ever create 'student'.
     */
    role: { type: String, enum: ROLES, default: 'student' },

    usn: { type: String, trim: true, uppercase: true, maxlength: 20, default: '' },
    preferences: { type: preferenceSchema, default: () => ({}) },

    // Senior verifier / admin fields, set by an administrator only.
    department: { type: String, trim: true, maxlength: 120, default: '' },
    designation: { type: String, trim: true, maxlength: 120, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    recentSearches: { type: [String], default: [], select: false },
    reputation: { type: Number, default: 0, min: 0 },

    isActive: { type: Boolean, default: true },
    /** Invalidates every token issued before this moment (password change / forced logout). */
    passwordChangedAt: { type: Date, default: null },
    sessionsRevokedAt: { type: Date, default: null },
    lastLoginAt: { type: Date, default: null },
    failedLoginCount: { type: Number, default: 0, min: 0, select: false },
    lockedUntil: { type: Date, default: null, select: false },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform(doc, ret) {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        delete ret.passwordHash;
        delete ret.passwordChangedAt;
        delete ret.sessionsRevokedAt;
        delete ret.recentSearches;
        delete ret.failedLoginCount;
        delete ret.lockedUntil;
        return ret;
      },
    },
  }
);

userSchema.virtual('badge').get(function badge() { return badgeFor(this.reputation); });

userSchema.index({ role: 1, createdAt: -1 });
userSchema.index({ reputation: -1 });
userSchema.index({ name: 1 });

/** Cost factor 12: deliberately slow, so a leaked hash is expensive to attack. */
userSchema.statics.hashPassword = function hashPassword(plain) { return bcrypt.hash(plain, 12); };
userSchema.methods.verifyPassword = function verifyPassword(plain) { return bcrypt.compare(plain, this.passwordHash); };

/** True when a token issued at `iatSeconds` is no longer acceptable. */
userSchema.methods.isTokenStale = function isTokenStale(iatSeconds) {
  const cutoffs = [this.passwordChangedAt, this.sessionsRevokedAt].filter(Boolean);
  return cutoffs.some((d) => Math.floor(d.getTime() / 1000) >= iatSeconds);
};

module.exports = mongoose.model('User', userSchema);
