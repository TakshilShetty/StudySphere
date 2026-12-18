'use strict';

/** An error with an HTTP status attached. Anything else becomes a generic 500. */
class AppError extends Error {
  constructor(message, status = 400, extra = {}) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.expose = true;
    Object.assign(this, extra);
  }
}

/** Wraps an async handler so rejected promises reach the error handler. */
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function notFound(req, res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
}

/**
 * Converts every failure into a safe JSON body. Internal details (stack traces,
 * driver messages, paths) are logged server-side and never sent to the client.
 */
function errorHandler(err, req, res, _next) {
  let status = err.status || err.statusCode || 500;
  let message = err.expose && err.message ? err.message : 'Something went wrong. Please try again.';
  let errors = err.errors;

  if (err.name === 'ValidationError' && err.errors) {
    status = 400;
    message = 'Please check the highlighted fields';
    errors = Object.fromEntries(Object.entries(err.errors).map(([k, v]) => [k, v.message]));
  } else if (err.name === 'CastError') {
    status = 400;
    message = 'That identifier is not valid';
    errors = undefined;
  } else if (err.code === 11000) {
    status = 409;
    const field = Object.keys(err.keyPattern || { value: 1 })[0];
    message = field === 'email' ? 'An account with that email already exists' : 'That record already exists';
    errors = undefined;
  } else if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    status = 401;
    message = 'Your session is no longer valid. Please log in again.';
    errors = undefined;
  } else if (err.code === 'LIMIT_FILE_SIZE') {
    status = 413;
    message = 'That file is too large';
  } else if (err.code && String(err.code).startsWith('LIMIT_')) {
    status = 400;
    message = 'That upload could not be accepted';
  }

  if (status >= 500) {
    console.error('[error]', req.method, req.originalUrl, '-', err.message);
    if (process.env.NODE_ENV !== 'production' && err.stack) console.error(err.stack);
  }

  const body = { success: false, message };
  if (errors) body.errors = errors;
  res.status(status).json(body);
}

module.exports = { AppError, asyncHandler, notFound, errorHandler };
