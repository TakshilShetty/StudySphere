'use strict';
const { rateLimit } = require('express-rate-limit');

const isTest = process.env.NODE_ENV === 'test';
const common = { standardHeaders: 'draft-7', legacyHeaders: false, skip: () => isTest };

/** Broad ceiling for the whole API. */
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 600,
  message: { success: false, message: 'Too many requests. Please slow down and try again shortly.' },
  ...common,
});

/** Tight limit on credential endpoints, counted per IP. */
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  message: { success: false, message: 'Too many sign-in attempts. Please wait 15 minutes and try again.' },
  ...common,
});

const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  message: { success: false, message: 'Upload limit reached for this hour. Please try again later.' },
  ...common,
});

const searchLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  message: { success: false, message: 'Too many searches. Please wait a moment.' },
  ...common,
});

const writeLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 100,
  message: { success: false, message: 'Too many changes in a short time. Please wait a few minutes.' },
  ...common,
});

module.exports = { apiLimiter, authLimiter, uploadLimiter, searchLimiter, writeLimiter };
