const mongoose = require('mongoose');

// One row per (user, resource): powers "Recently viewed" and recommendations.
const viewHistorySchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  resource: { type: mongoose.Schema.Types.ObjectId, ref: 'Resource', required: true },
  viewedAt: { type: Date, default: Date.now },
  views: { type: Number, default: 1 },
});

viewHistorySchema.index({ user: 1, resource: 1 }, { unique: true });
viewHistorySchema.index({ user: 1, viewedAt: -1 });
viewHistorySchema.index({ resource: 1 });

module.exports = mongoose.model('ViewHistory', viewHistorySchema);
