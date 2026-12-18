'use strict';
const mongoose = require('mongoose');
const { AppError } = require('./errorHandler');

/**
 * Strips the MongoDB operator syntax out of user input, so a body like
 * { "email": { "$gt": "" } } can never become a query operator (NoSQL injection).
 * Keys starting with $ are dropped; dots in keys are replaced.
 */
function scrub(value, depth = 0) {
  if (depth > 8 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => scrub(v, depth + 1));
  const out = {};
  for (const [key, val] of Object.entries(value)) {
    if (key.startsWith('$')) continue;
    out[key.replace(/\./g, '_')] = scrub(val, depth + 1);
  }
  return out;
}

function sanitizeInput(req, res, next) {
  if (req.body && typeof req.body === 'object') req.body = scrub(req.body);
  if (req.params && typeof req.params === 'object') Object.assign(req.params, scrub(req.params));
  // req.query is a getter on Express 5-style setups; mutate in place instead of reassigning.
  if (req.query && typeof req.query === 'object') {
    const cleaned = scrub(req.query);
    for (const k of Object.keys(req.query)) delete req.query[k];
    Object.assign(req.query, cleaned);
  }
  next();
}

/** Removes characters that would let stored text break out as markup. */
function stripTags(value = '') {
  return String(value).replace(/<[^>]*>/g, '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
}

/** Throws unless `value` is a valid ObjectId. Returns the value for chaining. */
function requireObjectId(value, field = 'id') {
  if (!mongoose.Types.ObjectId.isValid(String(value || ''))) {
    throw new AppError(`That ${field} is not valid`, 400, { errors: { [field]: 'Invalid identifier' } });
  }
  return String(value);
}

/** Picks only the named keys. The defence against mass assignment. */
function pick(source = {}, keys = []) {
  const out = {};
  for (const key of keys) if (source[key] !== undefined) out[key] = source[key];
  return out;
}

/** Throws when any key outside `allowed` is present, so unknown fields fail loudly. */
function rejectUnknown(source = {}, allowed = [], label = 'request') {
  const extra = Object.keys(source).filter((k) => !allowed.includes(k));
  if (extra.length) {
    throw new AppError(`Unexpected ${label} field: ${extra[0]}`, 400, { errors: { [extra[0]]: 'Not allowed' } });
  }
}

/** Parses page/limit query parameters within safe bounds. */
function parsePaging(query = {}, { defaultLimit = 12, maxLimit = 50 } = {}) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const requested = parseInt(query.limit, 10);
  const limit = Math.min(maxLimit, Math.max(1, Number.isFinite(requested) ? requested : defaultLimit));
  return { page, limit, skip: (page - 1) * limit };
}

/** Rejects a password that is too short, too simple or an obvious choice. */
const COMMON_PASSWORDS = new Set([
  'password', 'password1', 'password123', '12345678', '123456789', 'qwerty123',
  'admin123', 'letmein', 'welcome1', 'iloveyou', 'studysphere',
]);
function assertStrongPassword(password, field = 'password') {
  const value = String(password || '');
  const fail = (msg) => { throw new AppError(msg, 400, { errors: { [field]: msg } }); };
  if (value.length < 10) fail('Password must be at least 10 characters long');
  if (value.length > 128) fail('Password must be shorter than 128 characters');
  if (COMMON_PASSWORDS.has(value.toLowerCase())) fail('That password is too common. Please choose another.');
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((re) => re.test(value)).length;
  if (classes < 3) fail('Use a mix of upper case, lower case, numbers and symbols (at least three of the four)');
  return value;
}

module.exports = { sanitizeInput, stripTags, requireObjectId, pick, rejectUnknown, parsePaging, assertStrongPassword };
