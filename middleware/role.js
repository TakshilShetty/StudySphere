'use strict';
const { AppError } = require('./errorHandler');

/**
 * Role gate. Always used after `protect`, so the role compared here is the one
 * stored in the database for this account, not a value sent by the client.
 */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(new AppError('Please log in to continue', 401));
    if (!roles.includes(req.user.role)) {
      return next(new AppError('You do not have permission to do this', 403));
    }
    next();
  };
}

const adminOnly = requireRole('admin');
const seniorOnly = requireRole('senior');
const staffOnly = requireRole('senior', 'admin');

/**
 * Ownership gate for a loaded document. An admin may always act; anyone else
 * must be the owner. Used for edit, replace and delete of a material.
 */
function requireOwnerOrAdmin(getOwnerId) {
  return (req, res, next) => {
    if (!req.user) return next(new AppError('Please log in to continue', 401));
    if (req.user.role === 'admin') return next();
    const ownerId = String(getOwnerId(req) || '');
    if (ownerId && ownerId === String(req.user._id)) return next();
    return next(new AppError('You can only change your own uploads', 403));
  };
}

module.exports = { requireRole, adminOnly, seniorOnly, staffOnly, requireOwnerOrAdmin };
