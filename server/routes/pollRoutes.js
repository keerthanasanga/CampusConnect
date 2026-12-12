const express = require('express');
const { body } = require('express-validator');
const pollController = require('../controllers/pollController');
const { authenticate, optionalAuth, authorize } = require('../middleware/auth');
const { validateRequest } = require('../middleware/validate');

const router = express.Router();

router.get('/', optionalAuth, pollController.listPolls);

router.post(
  '/',
  authenticate,
  authorize('admin'),
  [
    body('question').trim().isLength({ min: 5, max: 200 }).withMessage('Question must be 5 to 200 characters'),
    body('options').isArray({ min: 2, max: 8 }).withMessage('Provide 2 to 8 poll options')
  ],
  validateRequest,
  pollController.createPoll
);

router.post(
  '/:id/vote',
  authenticate,
  [body('optionId').isInt({ min: 1 }).withMessage('Valid optionId is required')],
  validateRequest,
  pollController.votePoll
);

router.patch('/:id/toggle', authenticate, authorize('admin'), pollController.togglePoll);
router.delete('/:id', authenticate, authorize('admin'), pollController.deletePoll);

module.exports = router;
