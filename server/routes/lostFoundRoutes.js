const express = require('express');
const { body } = require('express-validator');
const lostFoundController = require('../controllers/lostFoundController');
const { authenticate, optionalAuth, authorize } = require('../middleware/auth');
const { upload } = require('../middleware/upload');
const { validateRequest } = require('../middleware/validate');

const router = express.Router();

router.get('/review', authenticate, authorize('faculty'), lostFoundController.listReviewItems);
router.get('/conversations', authenticate, lostFoundController.listConversations);
router.get('/conversations/:id/messages', authenticate, lostFoundController.listConversationMessages);
router.post(
  '/conversations/:id/messages',
  authenticate,
  [
    body('message').trim().isLength({ min: 1, max: 1000 }).withMessage('Message must be 1 to 1000 characters')
  ],
  validateRequest,
  lostFoundController.sendConversationMessage
);
router.get('/:id/matches', authenticate, lostFoundController.findMatches);
router.get('/', optionalAuth, lostFoundController.listItems);

router.post(
  '/',
  authenticate,
  upload.single('photo'),
  [
    body('itemType').isIn(['lost', 'found']).withMessage('Type must be lost or found'),
    body('title').trim().isLength({ min: 3, max: 120 }).withMessage('Item title must be 3 to 120 characters'),
    body('category').trim().notEmpty().withMessage('Category is required'),
    body('description').trim().isLength({ min: 5, max: 600 }).withMessage('Description is required'),
    body('location').trim().notEmpty().withMessage('Location is required'),
    body('itemDate').notEmpty().withMessage('Date is required')
  ],
  validateRequest,
  lostFoundController.createItem
);

router.patch('/:id/return', authenticate, lostFoundController.markReturned);

router.post(
  '/:id/contact',
  authenticate,
  [
    body('message').trim().isLength({ min: 1, max: 1000 }).withMessage('Message must be 1 to 1000 characters')
  ],
  validateRequest,
  lostFoundController.sendContactRequest
);

router.get('/:id/contacts', authenticate, lostFoundController.listContactRequests);

module.exports = router;
