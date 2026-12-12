const express = require('express');
const { body } = require('express-validator');
const noticeController = require('../controllers/noticeController');
const { authenticate, authorize } = require('../middleware/auth');
const { upload } = require('../middleware/upload');
const { validateRequest } = require('../middleware/validate');

const router = express.Router();

router.get('/', noticeController.listNotices);
router.get('/:id', noticeController.getNoticeById);

router.post(
  '/',
  authenticate,
  authorize('admin', 'faculty'),
  upload.single('attachment'),
  [
    body('title').trim().isLength({ min: 3, max: 140 }).withMessage('Title must be 3 to 140 characters'),
    body('category').trim().notEmpty().withMessage('Category is required'),
    body('content').trim().isLength({ min: 10, max: 3000 }).withMessage('Notice content must be at least 10 characters')
  ],
  validateRequest,
  noticeController.createNotice
);

router.put(
  '/:id',
  authenticate,
  authorize('admin', 'faculty'),
  [
    body('title').optional().trim().isLength({ min: 3, max: 140 }),
    body('category').optional().trim().notEmpty(),
    body('content').optional().trim().isLength({ min: 10, max: 3000 })
  ],
  validateRequest,
  noticeController.updateNotice
);

router.delete('/:id', authenticate, authorize('admin', 'faculty'), noticeController.deleteNotice);

module.exports = router;
