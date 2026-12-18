'use strict';
const { User, RevokedToken, Subject } = require('../models');
const { signToken } = require('../middleware/auth');
const { asyncHandler, AppError } = require('../middleware/errorHandler');
const { pick, stripTags, assertStrongPassword, requireObjectId } = require('../middleware/validate');
const { serializeUser } = require('../utils/serialize');
const { audit } = require('../utils/audit');
const { SEMESTERS_BY_YEAR, YEARS_OF_STUDY } = require('../config/constants');

const LOCK_AFTER_ATTEMPTS = 8;
const LOCK_MINUTES = 15;

/** Same wording for an unknown email and a wrong password, so accounts cannot be enumerated. */
const INVALID_CREDENTIALS = 'Email or password is incorrect';

/**
 * POST /api/auth/register
 * Public registration. The role is hard-coded to 'student': a `role` field in
 * the body is ignored, so nobody can register themselves as senior or admin.
 */
const register = asyncHandler(async (req, res) => {
  const body = pick(req.body, ['name', 'email', 'password', 'usn']);
  const name = stripTags(body.name || '');
  const email = String(body.email || '').trim().toLowerCase();
  if (name.length < 2) throw new AppError('Please enter your name', 400, { errors: { name: 'Name is required' } });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    throw new AppError('Please enter a valid email address', 400, { errors: { email: 'Invalid email' } });
  }
  assertStrongPassword(body.password);

  if (await User.exists({ email })) throw new AppError('An account with that email already exists', 409, { errors: { email: 'Already registered' } });

  const user = await User.create({
    name,
    email,
    usn: stripTags(body.usn || '').toUpperCase().slice(0, 20),
    passwordHash: await User.hashPassword(body.password),
    role: 'student', // never taken from the request
  });

  await audit(req, 'user.register', { targetType: 'User', targetId: user._id });
  const { token } = signToken(user);
  res.status(201).json({ success: true, message: 'Account created', data: { user: serializeUser(user), token } });
});

/**
 * POST /api/auth/login
 * Shared by the student and senior portals. `portal: 'senior'` only changes the
 * error message when the account is not a senior; it grants nothing.
 */
const login = asyncHandler(async (req, res) => {
  const { email: rawEmail, password, portal } = pick(req.body, ['email', 'password', 'portal']);
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!email || !password) throw new AppError(INVALID_CREDENTIALS, 401);

  const user = await User.findOne({ email }).select('+passwordHash +failedLoginCount +lockedUntil');
  if (!user) throw new AppError(INVALID_CREDENTIALS, 401);

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    const minutes = Math.ceil((user.lockedUntil - Date.now()) / 60000);
    throw new AppError(`Too many failed attempts. Try again in ${minutes} minute(s).`, 429);
  }
  if (!user.isActive) throw new AppError('This account has been deactivated. Contact an administrator.', 403);

  const ok = await user.verifyPassword(String(password));
  if (!ok) {
    user.failedLoginCount = (user.failedLoginCount || 0) + 1;
    if (user.failedLoginCount >= LOCK_AFTER_ATTEMPTS) {
      user.lockedUntil = new Date(Date.now() + LOCK_MINUTES * 60000);
      user.failedLoginCount = 0;
    }
    await user.save();
    throw new AppError(INVALID_CREDENTIALS, 401);
  }

  if (portal === 'senior' && user.role !== 'senior') {
    throw new AppError('This portal is for Senior Verifier accounts. Please use the student sign-in.', 403);
  }

  user.failedLoginCount = 0;
  user.lockedUntil = null;
  user.lastLoginAt = new Date();
  await user.save();

  const { token } = signToken(user);
  res.json({ success: true, message: 'Signed in', data: { user: serializeUser(user), token } });
});

/**
 * POST /api/auth/logout
 * Revokes the presented token by its unique id, so it stops working immediately
 * instead of remaining valid until expiry.
 */
const logout = asyncHandler(async (req, res) => {
  if (req.user?.tokenId) {
    await RevokedToken.updateOne(
      { jti: req.user.tokenId },
      { $setOnInsert: { user: req.user._id, expiresAt: req.user.tokenExpiresAt || new Date(Date.now() + 7 * 86400000) } },
      { upsert: true }
    );
  }
  res.json({ success: true, message: 'Signed out' });
});

/** POST /api/auth/logout-all — ends every session for this account. */
const logoutAll = asyncHandler(async (req, res) => {
  req.user.sessionsRevokedAt = new Date();
  await req.user.save();
  await audit(req, 'user.logout_all', { targetType: 'User', targetId: req.user._id });
  res.json({ success: true, message: 'Signed out of all devices' });
});

/** GET /api/auth/me */
const me = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).populate('preferences.group preferences.scheme');
  res.json({ success: true, data: { user: serializeUser(user) } });
});

/**
 * PATCH /api/auth/me
 * Profile fields only. role, reputation, isActive and every verification field
 * are absent from this list, so they cannot be set by mass assignment.
 */
const updateProfile = asyncHandler(async (req, res) => {
  const body = pick(req.body, ['name', 'usn']);
  if (body.name !== undefined) {
    const name = stripTags(body.name);
    if (name.length < 2) throw new AppError('Please enter your name', 400, { errors: { name: 'Name is required' } });
    req.user.name = name;
  }
  if (body.usn !== undefined) req.user.usn = stripTags(body.usn).toUpperCase().slice(0, 20);
  await req.user.save();
  res.json({ success: true, message: 'Profile updated', data: { user: serializeUser(req.user) } });
});

/**
 * PUT /api/auth/preferences
 * Saves the academic default per account. Each id is validated against the
 * stored catalogue, and the semester must belong to the chosen year.
 */
const savePreferences = asyncHandler(async (req, res) => {
  const body = pick(req.body, ['schemeId', 'yearOfStudy', 'groupId', 'semester', 'electives']);
  const prefs = req.user.preferences || {};

  if (body.yearOfStudy !== undefined && body.yearOfStudy !== null) {
    const year = Number(body.yearOfStudy);
    if (!YEARS_OF_STUDY.includes(year)) throw new AppError('Choose a valid year of study', 400, { errors: { yearOfStudy: 'Invalid year' } });
    prefs.yearOfStudy = year;
  }
  if (body.semester !== undefined && body.semester !== null) {
    const semester = Number(body.semester);
    const allowed = SEMESTERS_BY_YEAR[prefs.yearOfStudy] || [];
    if (!allowed.includes(semester)) {
      throw new AppError(`Year ${prefs.yearOfStudy} has semesters ${allowed.join(' and ')}`, 400, { errors: { semester: 'Not valid for that year' } });
    }
    prefs.semester = semester;
  }
  if (body.schemeId) prefs.scheme = requireObjectId(body.schemeId, 'schemeId');
  if (body.groupId) prefs.group = requireObjectId(body.groupId, 'groupId');

  if (Array.isArray(body.electives)) {
    const ids = body.electives.slice(0, 12).map((id) => requireObjectId(id, 'electives'));
    // Every chosen elective must be a real subject that is actually an elective.
    const found = await Subject.find({ _id: { $in: ids }, electiveGroup: { $ne: 'core' } }).select('_id');
    if (found.length !== ids.length) {
      throw new AppError('One of those elective choices is not available', 400, { errors: { electives: 'Invalid selection' } });
    }
    prefs.electives = ids;
  }

  prefs.completedSetup = true;
  prefs.updatedAt = new Date();
  req.user.preferences = prefs;
  await req.user.save();

  const user = await User.findById(req.user._id).populate('preferences.group preferences.scheme');
  res.json({ success: true, message: 'Academic preferences saved', data: { user: serializeUser(user) } });
});

/**
 * POST /api/auth/change-password
 * Requires the current password, then stamps passwordChangedAt so every token
 * issued before now stops working.
 */
const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = pick(req.body, ['currentPassword', 'newPassword']);
  const user = await User.findById(req.user._id).select('+passwordHash');
  if (!currentPassword || !(await user.verifyPassword(String(currentPassword)))) {
    throw new AppError('Your current password is incorrect', 401, { errors: { currentPassword: 'Incorrect' } });
  }
  assertStrongPassword(newPassword, 'newPassword');
  if (await user.verifyPassword(String(newPassword))) {
    throw new AppError('Choose a password you have not used here before', 400, { errors: { newPassword: 'Same as current' } });
  }

  user.passwordHash = await User.hashPassword(String(newPassword));
  user.passwordChangedAt = new Date();
  await user.save();
  await audit(req, 'user.change_password', { targetType: 'User', targetId: user._id });

  // Issue a fresh token so the caller is not logged out by their own change.
  const { token } = signToken(user);
  res.json({ success: true, message: 'Password changed. Other devices have been signed out.', data: { token } });
});

module.exports = { register, login, logout, logoutAll, me, updateProfile, savePreferences, changePassword };
