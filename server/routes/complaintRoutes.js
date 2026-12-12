const express = require('express');
const { body } = require('express-validator');
const complaintController = require('../controllers/complaintController');
const { authenticate, authorize } = require('../middleware/auth');
const { upload } = require('../middleware/upload');
const { validateRequest } = require('../middleware/validate');
const { complaintSubmitLimiter } = require('../middleware/rateLimit');

const router = express.Router();

// Public tracking endpoint (never reveals student identity)
router.get('/track/:trackingId', complaintController.trackComplaint);

// Admin CSV export & manual escalation trigger
router.get('/export/csv', authenticate, authorize('admin'), complaintController.exportComplaintsCsv);
router.post('/escalate/run', authenticate, authorize('admin'), complaintController.runEscalationNow);

// Authenticated list & submit
router.get('/', authenticate, complaintController.listComplaints);

router.post(
  '/',
  authenticate,
  complaintSubmitLimiter,
  upload.single('attachment'),
  [
    body('topic').trim().notEmpty().withMessage('Topic is required'),
    body('urgency').isIn(['Low', 'Medium', 'High']).withMessage('Urgency must be Low, Medium, or High'),
    body('description')
      .trim()
      .isLength({ min: 10, max: 500 })
      .withMessage('Description must be between 10 and 500 characters')
  ],
  validateRequest,
  complaintController.submitComplaint
);

router.get('/:id', authenticate, complaintController.getComplaintById);

router.patch(
  '/:id/assign',
  authenticate,
  authorize('admin'),
  [
    body('departmentId').isInt({ min: 1 }).withMessage('Valid departmentId is required'),
    body('comment').optional().trim().isLength({ max: 500 })
  ],
  validateRequest,
  complaintController.assignComplaint
);

router.patch(
  '/:id/status',
  authenticate,
  authorize('faculty', 'admin'),
  [
    body('status')
      .optional()
      .isIn(['Received', 'Assigned', 'In progress', 'Resolved', 'Closed'])
      .withMessage('Invalid complaint status'),
    body('comment').optional().trim().isLength({ max: 600 }).withMessage('Comment cannot exceed 600 characters'),
    body('expectedResolutionDate').optional({ values: 'falsy' }).isISO8601().withMessage('Expected date must be YYYY-MM-DD')
  ],
  validateRequest,
  complaintController.updateComplaintStatus
);

router.patch(
  '/:id/resolution',
  authenticate,
  authorize('student'),
  [
    body('action').isIn(['confirm', 'reopen']).withMessage('Action must be confirm or reopen'),
    body('reason').optional().trim().isLength({ max: 500 })
  ],
  validateRequest,
  complaintController.studentResolutionAction
);

module.exports = router;
