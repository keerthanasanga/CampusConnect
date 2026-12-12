const express = require('express');
const { body } = require('express-validator');
const userController = require('../controllers/userController');
const { authenticate } = require('../middleware/auth');
const { validateRequest } = require('../middleware/validate');

const router = express.Router();

router.use(authenticate);

router.get('/profile', userController.getProfile);

router.put(
  '/profile',
  [
    body('fullName').optional().trim().isLength({ min: 2, max: 80 }).withMessage('Full name must be 2 to 80 characters'),
    body('phone').optional().trim().isLength({ max: 25 }).withMessage('Phone number is too long'),
    body('bio').optional().trim().isLength({ max: 300 }).withMessage('Bio must be at most 300 characters')
  ],
  validateRequest,
  userController.updateProfile
);

router.put(
  '/password',
  [
    body('currentPassword').notEmpty().withMessage('Current password is required'),
    body('newPassword').isLength({ min: 6, max: 100 }).withMessage('New password must be at least 6 characters')
  ],
  validateRequest,
  userController.changePassword
);

module.exports = router;
