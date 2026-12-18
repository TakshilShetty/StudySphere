'use strict';
const mongoose = require('mongoose');

const viewHistorySchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    material: { type: mongoose.Schema.Types.ObjectId, ref: 'Material', required: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    viewedAt: { type: Date, default: Date.now },
    viewCount: { type: Number, default: 1, min: 1 },
  },
  { timestamps: false }
);

viewHistorySchema.index({ user: 1, material: 1 }, { unique: true });
viewHistorySchema.index({ user: 1, viewedAt: -1 });

module.exports = mongoose.model('ViewHistory', viewHistorySchema);
