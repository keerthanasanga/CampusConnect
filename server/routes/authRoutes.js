const express = require('express');
const { body } = require('express-validator');
const authController = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');
const { validateRequest } = require('../middleware/validate');
const { loginLimiter } = require('../middleware/rateLimit');

const router = express.Router();

router.post(
  '/register',
  [
    body('fullName').trim().isLength({ min: 2, max: 80 }).withMessage('Full name must be 2 to 80 characters'),
    body('email').trim().isEmail().withMessage('Valid college email is required'),
    body('role').optional().isIn(['student', 'faculty']).withMessage('Only student and faculty accounts can self-register'),
    body('rollNumber')
      .if((_value, { req }) => (req.body.role || 'student') === 'student')
      .trim()
      .isLength({ min: 3, max: 30 })
      .withMessage('College roll number is required for student accounts'),
    body('departmentId')
      .if((_value, { req }) => req.body.role === 'faculty')
      .notEmpty()
      .isInt({ min: 1 })
      .withMessage('Select a valid department for your faculty account'),
    body('password').isLength({ min: 6, max: 100 }).withMessage('Password must be at least 6 characters')
  ],
  validateRequest,
  authController.register
);

router.post(
  '/login',
  loginLimiter,
  [
    body('email').trim().isEmail().withMessage('Valid email is required'),
    body('password').notEmpty().withMessage('Password is required')
  ],
  validateRequest,
  authController.login
);

router.post('/logout', authController.logout);

router.get('/me', authenticate, authController.me);

router.post(
  '/forgot-password',
  loginLimiter,
  [body('email').trim().isEmail().withMessage('Valid email is required')],
  validateRequest,
  authController.forgotPassword
);

router.post(
  '/reset-password',
  [
    body('token').trim().notEmpty().withMessage('Reset token is required'),
    body('password').isLength({ min: 6, max: 100 }).withMessage('New password must be at least 6 characters')
  ],
  validateRequest,
  authController.resetPassword
);

module.exports = router;
