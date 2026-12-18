'use strict';
const { RANKING } = require('../config/constants');

/**
 * Bayesian average: a single five-star review should not outrank a note with
 * forty reviews averaging 4.6. Every material starts with PRIOR_WEIGHT
 * imaginary reviews at PRIOR_MEAN, which the real reviews then pull on.
 */
function bayesianRating(avgRating = 0, reviewCount = 0) {
  const { PRIOR_MEAN, PRIOR_WEIGHT } = RANKING;
  if (!reviewCount) return PRIOR_MEAN;
  return (PRIOR_MEAN * PRIOR_WEIGHT + avgRating * reviewCount) / (PRIOR_WEIGHT + reviewCount);
}

/**
 * Trust score 0-100 used for default ordering. Verification is the single
 * biggest factor, then rating, then real usage, minus a penalty for reports.
 */
function trustScore(material = {}) {
  const verified = material.verificationStatus === 'verified' ? 35 : 0;
  const rating = (bayesianRating(material.avgRating, material.reviewCount) / 5) * 30;
  const reviews = Math.min(Math.log10((material.reviewCount || 0) + 1) * 10, 10);
  const downloads = Math.min(Math.log10((material.downloadCount || 0) + 1) * 8, 15);
  const completeness = ((material.quality?.score || 0) / 100) * 10;
  const reports = Math.min((material.reportCount || 0) * 5, 25);
  return Math.max(0, Math.min(100, Math.round(verified + rating + reviews + downloads + completeness - reports)));
}

/** Recomputes the cached rating/score fields on a material document in place. */
function applyRankingFields(material) {
  material.bayesRating = Number(bayesianRating(material.avgRating, material.reviewCount).toFixed(4));
  material.score = trustScore(material);
  return material;
}

/** Mongo sort spec for each public sort option. */
function sortSpec(option = 'relevance') {
  switch (option) {
    case 'rating':    return { bayesRating: -1, reviewCount: -1, createdAt: -1 };
    case 'reviews':   return { reviewCount: -1, bayesRating: -1 };
    case 'newest':    return { createdAt: -1 };
    case 'downloads': return { downloadCount: -1, createdAt: -1 };
    case 'verified':  return { verificationStatus: 1, 'verification.verifiedAt': -1 };
    default:          return { score: -1, createdAt: -1 };
  }
}

module.exports = { bayesianRating, trustScore, applyRankingFields, sortSpec };
