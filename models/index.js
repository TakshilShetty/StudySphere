'use strict';
/** Single import point, so scripts and tests register every model exactly once. */
module.exports = {
  Scheme: require('./Scheme'),
  AcademicGroup: require('./AcademicGroup'),
  Subject: require('./Subject'),
  User: require('./User'),
  Material: require('./Material'),
  VerificationRecord: require('./VerificationRecord'),
  Review: require('./Review'),
  Bookmark: require('./Bookmark'),
  Report: require('./Report'),
  Notification: require('./Notification'),
  ViewHistory: require('./ViewHistory'),
  AuditLog: require('./AuditLog'),
  RevokedToken: require('./RevokedToken'),
};
