'use strict';
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { User, RevokedToken } = require('../models');
const { getJwtSecret, JWT } = require('../config/constants');
const { AppError, asyncHandler } = require('./errorHandler');

/**
 * Issues a session token.
 *
 * The payload carries only an identifier and a unique token id. The role is
 * deliberately NOT trusted from the token at request time: it is re-read from
 * the database, so editing a stored token or its claims cannot raise privilege.
 */
function signToken(user) {
  const jti = crypto.randomUUID();
  const token = jwt.sign(
    { sub: String(user._id), jti },
    getJwtSecret(),
    { algorithm: JWT.ALGORITHM, expiresIn: JWT.EXPIRES_IN, issuer: JWT.ISSUER, audience: JWT.AUDIENCE }
  );
  return { token, jti };
}

function readBearerToken(req) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  return scheme && scheme.toLowerCase() === 'bearer' && token ? token : null;
}

/**
 * Verifies a token and loads its user.
 *
 * Enforced on every protected request:
 *  - expected signing algorithm (prevents "alg: none" and algorithm confusion)
 *  - signature, expiry, issuer and audience
 *  - explicit logout revocation (jti blocklist)
 *  - password change / forced logout cutoffs
 *  - account still exists and is still active
 */
async function authenticate(token) {
  const decoded = jwt.verify(token, getJwtSecret(), {
    algorithms: [JWT.ALGORITHM],
    issuer: JWT.ISSUER,
    audience: JWT.AUDIENCE,
  });

  if (decoded.jti) {
    const revoked = await RevokedToken.exists({ jti: decoded.jti });
    if (revoked) throw new AppError('You have been signed out. Please log in again.', 401);
  }

  const user = await User.findById(decoded.sub);
  if (!user) throw new AppError('The account for this session no longer exists', 401);
  if (!user.isActive) throw new AppError('This account has been deactivated', 403);
  if (user.isTokenStale(decoded.iat)) throw new AppError('Your session has ended. Please log in again.', 401);

  user.tokenId = decoded.jti;
  user.tokenExpiresAt = decoded.exp ? new Date(decoded.exp * 1000) : null;
  return user;
}

/** The route requires a signed-in user. */
const protect = asyncHandler(async (req, res, next) => {
  const token = readBearerToken(req);
  if (!token) throw new AppError('Please log in to continue', 401);
  req.user = await authenticate(token);
  next();
});

/** Attaches req.user when a valid token is present; anonymous visitors pass through. */
const optionalAuth = asyncHandler(async (req, res, next) => {
  const token = readBearerToken(req);
  if (token) {
    try { req.user = await authenticate(token); } catch { req.user = undefined; }
  }
  next();
});

module.exports = { signToken, protect, optionalAuth, authenticate, readBearerToken };
