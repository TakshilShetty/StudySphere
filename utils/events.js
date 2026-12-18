'use strict';

/**
 * Minimal server-sent-events hub (brief §11).
 *
 * A student dashboard that is already open must update after a senior acts in a
 * separate session. Each signed-in browser holds one SSE connection; a decision
 * publishes to the uploader's channel and to a broadcast channel that listings
 * listen on, so counts and badges refresh without a page reload.
 */
const channels = new Map(); // userId | '*' -> Set<res>

function subscribe(key, res) {
  if (!channels.has(key)) channels.set(key, new Set());
  channels.get(key).add(res);
  return () => {
    const set = channels.get(key);
    if (!set) return;
    set.delete(res);
    if (!set.size) channels.delete(key);
  };
}

function send(res, payload) {
  try {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  } catch {
    /* the client went away; the close handler cleans up */
  }
}

/** Publishes to one user's channel. */
function publish(userId, payload) {
  const set = channels.get(String(userId));
  if (set) for (const res of set) send(res, payload);
}

/** Publishes to every listener, for changes that affect public counts. */
function broadcast(payload) {
  const set = channels.get('*');
  if (set) for (const res of set) send(res, payload);
}

/** Announces that a material's verification state changed. */
function publishVerificationChange({ materialId, subjectId, unitId, uploaderId, status, title }) {
  const payload = {
    kind: 'verification_changed',
    materialId: String(materialId),
    subjectId: String(subjectId || ''),
    unitId: String(unitId || ''),
    status,
    title: title || '',
    at: new Date().toISOString(),
  };
  broadcast(payload);
  if (uploaderId) publish(String(uploaderId), payload);
}

function listenerCount() {
  let total = 0;
  for (const set of channels.values()) total += set.size;
  return total;
}

module.exports = { subscribe, publish, broadcast, publishVerificationChange, listenerCount, channels };
