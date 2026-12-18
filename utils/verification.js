'use strict';
const { Material, VerificationRecord } = require('../models');
const { AppError } = require('../middleware/errorHandler');
const { applyRankingFields } = require('./ranking');
const { recomputeSubjectCounts } = require('./counts');
const { notify } = require('./notify');
const { publishVerificationChange } = require('./events');

/**
 * The single implementation of a verification decision.
 *
 * Both the senior portal (POST /api/senior/materials/:id/decision) and the
 * sample-data seed go through this function, so a demonstration badge is
 * produced by exactly the same workflow as a real one and is backed by a real
 * VerificationRecord. There is no path that fabricates an approval.
 *
 * Guards, in order:
 *   1. the material exists and has not been removed
 *   2. a reviewer may not decide on their own upload
 *   3. the decision must name the revision the reviewer actually saw
 *   4. the same decision is not recorded twice for one revision
 *   5. the status change is a conditional write, so only one of two
 *      simultaneous decisions can win
 */
const DECISIONS = {
  verify:          { action: 'verified',           toStatus: 'verified',          needsComment: false },
  reject:          { action: 'rejected',           toStatus: 'rejected',          needsComment: true },
  request_changes: { action: 'changes_requested',  toStatus: 'changes_requested',  needsComment: true },
};

async function applyDecision({ materialId, actor, decision, comment = '', revision, notifyUploader = true }) {
  const plan = DECISIONS[decision];
  if (!plan) throw new AppError('Choose verify, reject or request changes', 400, { errors: { decision: 'Invalid decision' } });
  if (plan.needsComment && String(comment).trim().length < 10) {
    throw new AppError('Please explain your decision so the uploader can act on it', 400, { errors: { comment: 'At least 10 characters' } });
  }

  const material = await Material.findById(materialId);
  if (!material) throw new AppError('That submission could not be found', 404);
  if (material.moderationStatus === 'removed') throw new AppError('That submission has been removed', 410);

  if (String(material.uploader) === String(actor._id)) {
    throw new AppError('You cannot review your own upload', 403);
  }

  const claimed = Number(revision);
  if (!Number.isFinite(claimed)) {
    throw new AppError('The review form is out of date. Reload the submission and try again.', 400, { errors: { revision: 'Required' } });
  }
  if (claimed !== material.revision) {
    throw new AppError(
      `This submission changed while you were reviewing it (you saw revision ${claimed}, it is now revision ${material.revision}). Reload it before deciding.`,
      409, { errors: { revision: 'Stale revision' }, currentRevision: material.revision }
    );
  }

  const already = await VerificationRecord.findOne({ material: material._id, revision: material.revision, action: plan.action });
  if (already) throw new AppError('That decision has already been recorded for this revision', 409);

  const fromStatus = material.verificationStatus;
  const claim = await Material.updateOne(
    { _id: material._id, revision: material.revision, verificationStatus: fromStatus },
    { $set: { verificationStatus: plan.toStatus } }
  );
  if (!claim.modifiedCount) throw new AppError('Another reviewer acted on this submission first. Reload the queue.', 409);

  // The record is written BEFORE the badge fields, so a badge can never point at
  // a decision that was not stored.
  const record = await VerificationRecord.create({
    material: material._id, actor: actor._id, actorName: actor.name, actorRole: actor.role,
    action: plan.action, fromStatus, toStatus: plan.toStatus, comment: String(comment).slice(0, 1200),
    revision: material.revision, materialTitle: material.title,
    subjectName: material.subjectName, unitNumber: material.unitNumber,
  });

  const fresh = await Material.findById(material._id);
  fresh.verification.reviewedBy = actor._id;
  fresh.verification.reviewedAt = new Date();
  fresh.verification.comment = String(comment).slice(0, 1200);
  fresh.verification.record = record._id;
  if (plan.toStatus === 'verified') {
    fresh.verification.verifiedBy = actor._id;
    fresh.verification.verifiedByName = actor.name;
    fresh.verification.verifiedAt = new Date();
    fresh.verification.verifiedRevision = fresh.revision;
  } else {
    fresh.verification.verifiedBy = null;
    fresh.verification.verifiedByName = '';
    fresh.verification.verifiedAt = null;
    fresh.verification.verifiedRevision = null;
  }
  applyRankingFields(fresh);
  await fresh.save();

  await recomputeSubjectCounts(fresh.subject);

  if (notifyUploader) {
    const titles = {
      verified: 'Your material was verified',
      rejected: 'Your material was rejected',
      changes_requested: 'Changes requested on your material',
    };
    const types = { verified: 'material_verified', rejected: 'material_rejected', changes_requested: 'changes_requested' };
    await notify(fresh.uploader, {
      type: types[plan.toStatus], title: titles[plan.toStatus],
      body: `${fresh.subjectName} · Unit ${fresh.unitNumber} · ${fresh.title}${comment ? ` — ${String(comment).slice(0, 160)}` : ''}`,
      material: fresh._id, link: `/materials/${fresh._id}`,
    });
  }

  publishVerificationChange({
    materialId: fresh._id, subjectId: fresh.subject, unitId: fresh.unit,
    uploaderId: fresh.uploader, status: fresh.verificationStatus, title: fresh.title,
  });

  return { material: fresh, record, plan, fromStatus };
}

module.exports = { applyDecision, DECISIONS };
