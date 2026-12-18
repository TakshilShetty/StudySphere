'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bayesianRating, trustScore, sortSpec } = require('../../utils/ranking');

test('one five-star review does not outrank a well-reviewed material', () => {
  assert.ok(bayesianRating(5, 1) < bayesianRating(4.6, 40));
});

test('a material with no reviews sits at the prior, not at zero', () => {
  assert.equal(bayesianRating(0, 0), 3.5);
});

test('many consistent reviews converge on the true average', () => {
  assert.ok(Math.abs(bayesianRating(4.8, 500) - 4.8) < 0.02);
});

test('verification is the largest single factor in the trust score', () => {
  const base = { avgRating: 4, reviewCount: 10, downloadCount: 50, quality: { score: 100 } };
  const verified = trustScore({ ...base, verificationStatus: 'verified' });
  const pending = trustScore({ ...base, verificationStatus: 'pending' });
  assert.ok(verified - pending >= 30);
});

test('reports push a material down', () => {
  const base = { verificationStatus: 'verified', avgRating: 5, reviewCount: 20 };
  assert.ok(trustScore({ ...base, reportCount: 5 }) < trustScore({ ...base, reportCount: 0 }));
});

test('the trust score stays inside 0 to 100', () => {
  assert.ok(trustScore({ verificationStatus: 'verified', avgRating: 5, reviewCount: 10000, downloadCount: 1e6, quality: { score: 100 } }) <= 100);
  assert.ok(trustScore({ reportCount: 100 }) >= 0);
});

test('every sort option yields a usable mongo sort', () => {
  for (const option of ['relevance', 'rating', 'reviews', 'newest', 'downloads', 'verified']) {
    const spec = sortSpec(option);
    assert.equal(typeof spec, 'object');
    assert.ok(Object.keys(spec).length > 0);
  }
});
