const router = require('express').Router();
const ctrl = require('../controllers/resourceController');
const { protect, optionalAuth } = require('../middleware/auth');
const { uploadDocument } = require('../middleware/upload');
const { validate, idParam } = require('../middleware/validate');
const { uploadLimiter, writeLimiter } = require('../middleware/rateLimit');
const { CATEGORY_VALUES, SETTINGS, ACADEMIC_YEAR_PATTERN } = require('../config/constants');

// Previews and downloads of public notes are open by default. With
// REQUIRE_LOGIN_FOR_DOWNLOAD=true they need a token (the frontend then fetches them as blobs).
const fileAccess = SETTINGS.REQUIRE_LOGIN_FOR_DOWNLOAD ? protect : optionalAuth;

const title = { type: 'string', min: 3, max: 150, label: 'Title' };
const description = { type: 'string', max: 1000, label: 'Description' };
const category = { type: 'string', enum: CATEGORY_VALUES, label: 'Category' };
const tags = { type: 'array', csv: true, maxItems: 10, itemMax: 30, label: 'Tags' };
const academicYear = { type: 'string', max: 9, pattern: ACADEMIC_YEAR_PATTERN, patternMessage: 'Use a year like 2024 or 2024-25', label: 'Academic year' };

router.get(
  '/similar',
  validate({ query: { subjectId: { type: 'objectId', required: true }, unitId: { type: 'objectId' }, category: { ...category, required: true }, title: { ...title, required: true } } }),
  ctrl.checkSimilar
);

router.post(
  '/quality-check',
  optionalAuth,
  validate({
    body: {
      title: { type: 'string', max: 150 },
      description: { type: 'string', max: 1000 },
      tags,
      subjectId: { type: 'objectId' },
      unitId: { type: 'objectId' },
      category,
      academicYear: { type: 'string', max: 9 },
      excludeId: { type: 'objectId' },
      fileKind: { type: 'string', enum: ['pdf', 'docx', 'pptx'] },
      pageCount: { type: 'int', min: 0, max: 100000 },
    },
  }),
  ctrl.qualityCheck
);

// Order matters: multer parses the multipart body first, then the fields are validated.
router.post(
  '/',
  protect,
  uploadLimiter,
  uploadDocument('file'),
  validate({
    body: {
      title: { ...title, required: true },
      description,
      category: { ...category, required: true },
      subjectId: { type: 'objectId', required: true, label: 'Subject' },
      unitId: { type: 'objectId', label: 'Unit' },
      tags,
      academicYear,
      force: { type: 'boolean', default: false },
    },
  }),
  ctrl.createResource
);

router.get('/:id', optionalAuth, validate({ params: idParam() }), ctrl.getResource);
router.get('/:id/preview', fileAccess, validate({ params: idParam() }), ctrl.previewFile);
router.get('/:id/download', fileAccess, validate({ params: idParam() }), ctrl.downloadFile);

router.put('/:id', protect, writeLimiter, validate({ params: idParam(), body: { title, description, tags, category, unitId: { type: 'objectId', label: 'Unit' }, clearUnit: { type: 'boolean' }, academicYear } }), ctrl.updateResource);
router.put('/:id/file', protect, uploadLimiter, validate({ params: idParam() }), uploadDocument('file'), ctrl.replaceFile);
router.delete('/:id', protect, writeLimiter, validate({ params: idParam() }), ctrl.deleteResource);

module.exports = router;
