'use strict';
const { Scheme, AcademicGroup, Subject } = require('../models');
const { SEMESTERS_BY_YEAR, CATEGORY_VALUES } = require('../config/constants');
const { AppError } = require('../middleware/errorHandler');
const { requireObjectId } = require('../middleware/validate');

/**
 * Re-validates a submitted academic path against the STORED catalogue.
 *
 * The client walks a guided selection, but none of that is trusted. Every
 * upload and edit is checked here using stored ids, so a crafted request cannot
 * attach a material to a unit that does not belong to its subject, to a subject
 * outside the chosen group, or to a semester the year does not have.
 *
 * @returns {{scheme, group, subject, unit, resolved}} fully loaded documents
 * @throws {AppError} 400 with a field-level message on any mismatch
 */
async function resolveAcademicPath(input = {}) {
  const errors = {};
  const fail = (message) => { throw new AppError(message, 400, { errors }); };

  const subjectId = requireObjectId(input.subjectId, 'subjectId');
  const unitId = requireObjectId(input.unitId, 'unitId');

  const subject = await Subject.findById(subjectId).populate('scheme group');
  if (!subject) { errors.subjectId = 'Subject not found'; fail('That subject does not exist'); }
  if (!subject.isActive) { errors.subjectId = 'Subject is not active'; fail('That subject is no longer available'); }

  // The unit must be one of THIS subject's units. This is the check that stops a
  // mismatched subject/unit pair, however the request was built.
  const unit = subject.findUnit(unitId);
  if (!unit) {
    errors.unitId = 'This unit does not belong to the selected subject';
    fail('Choose a unit that belongs to the selected subject');
  }

  const group = subject.group;
  const scheme = subject.scheme;
  if (!group || !scheme) fail('That subject is not linked to a valid scheme and branch');

  // When the client also sent a scheme/group/year/semester, they must agree with
  // the stored record rather than silently overriding it.
  if (input.schemeId && String(input.schemeId) !== String(scheme._id)) {
    errors.schemeId = 'Scheme does not match the selected subject';
    fail('That scheme does not match the selected subject');
  }
  if (input.groupId && String(input.groupId) !== String(group._id)) {
    errors.groupId = 'Branch or cycle does not match the selected subject';
    fail('That branch or cycle does not match the selected subject');
  }
  if (input.yearOfStudy && Number(input.yearOfStudy) !== subject.yearOfStudy) {
    errors.yearOfStudy = 'Year of study does not match the selected subject';
    fail('That year of study does not match the selected subject');
  }
  if (input.semester && subject.semester && Number(input.semester) !== subject.semester) {
    errors.semester = 'Semester does not match the selected subject';
    fail('That semester does not match the selected subject');
  }

  // The group must actually be offered in the subject's year of study.
  if (group.yearsOfStudy?.length && !group.yearsOfStudy.includes(subject.yearOfStudy)) {
    errors.groupId = 'This branch or cycle is not offered in that year';
    fail('That branch or cycle is not offered in the selected year');
  }
  // And the semester must be one the year actually has.
  const allowedSemesters = SEMESTERS_BY_YEAR[subject.yearOfStudy] || [];
  if (subject.semester && !allowedSemesters.includes(subject.semester)) {
    errors.semester = 'Semester is not valid for that year of study';
    fail('That semester does not belong to the selected year of study');
  }

  return {
    scheme,
    group,
    subject,
    unit,
    /** Denormalised fields to copy onto the material. */
    resolved: {
      scheme: scheme._id,
      group: group._id,
      subject: subject._id,
      unit: unit._id,
      schemeName: scheme.name,
      groupName: group.label,
      groupCode: group.code,
      subjectName: subject.name,
      subjectCode: subject.code,
      subjectAcronym: subject.acronym,
      unitNumber: unit.number,
      unitName: unit.name,
      yearOfStudy: subject.yearOfStudy,
      semester: subject.semester,
    },
  };
}

/** Validates a category against the four stored values. */
function assertCategory(category) {
  if (!CATEGORY_VALUES.includes(String(category))) {
    throw new AppError('Choose one of the four content categories', 400, {
      errors: { category: `Must be one of: ${CATEGORY_VALUES.join(', ')}` },
    });
  }
  return String(category);
}

/** Validates an optional exam session such as "2024" or "2024-25". */
function assertExamSession(value) {
  if (value === undefined || value === null || value === '') return null;
  const text = String(value).trim();
  if (!/^(19|20)\d{2}(-(\d{2}|(19|20)\d{2}))?$/.test(text)) {
    throw new AppError('Exam session should look like 2024 or 2024-25', 400, {
      errors: { examSession: 'Use a format such as 2024-25' },
    });
  }
  return text;
}

/** Loads the scheme marked current, falling back to the newest one. */
async function currentScheme() {
  return (await Scheme.findOne({ isCurrent: true })) || (await Scheme.findOne().sort({ code: -1 }));
}

/** Groups available for a year of study within a scheme. */
async function groupsForYear(schemeId, yearOfStudy) {
  const filter = { scheme: schemeId };
  if (yearOfStudy) filter.yearsOfStudy = Number(yearOfStudy);
  return AcademicGroup.find(filter).sort({ sortOrder: 1, label: 1 });
}

module.exports = { resolveAcademicPath, assertCategory, assertExamSession, currentScheme, groupsForYear };
