const express = require('express');
const { body } = require('express-validator');
const adminController = require('../controllers/adminController');
const { authenticate, authorize } = require('../middleware/auth');
const { validateRequest } = require('../middleware/validate');

const router = express.Router();

router.use(authenticate, authorize('admin'));

router.get('/stats', adminController.getDashboardStats);

router.get('/users', adminController.listUsers);
router.post(
  '/users',
  [
    body('fullName').trim().isLength({ min: 2, max: 80 }),
    body('email').trim().isEmail(),
    body('password').isLength({ min: 6 }),
    body('role').isIn(['student', 'faculty', 'admin'])
  ],
  validateRequest,
  adminController.createStaffUser
);
router.patch(
  '/users/:id',
  [
    body('role').optional().isIn(['student', 'faculty', 'admin']),
    body('isActive').optional().isBoolean()
  ],
  validateRequest,
  adminController.updateUser
);

router.get('/departments', adminController.listDepartments);
router.post(
  '/departments',
  [
    body('name').trim().isLength({ min: 2, max: 80 }).withMessage('Department name is required'),
    body('code').trim().isLength({ min: 2, max: 12 }).withMessage('Department code is required')
  ],
  validateRequest,
  adminController.createDepartment
);
router.put('/departments/:id', adminController.updateDepartment);
router.delete('/departments/:id', adminController.deleteDepartment);

router.get('/categories', adminController.listCategories);
router.post(
  '/categories',
  [body('name').trim().isLength({ min: 2, max: 60 }).withMessage('Category name is required')],
  validateRequest,
  adminController.createCategory
);
router.put('/categories/:id', adminController.updateCategory);
router.delete('/categories/:id', adminController.deleteCategory);

module.exports = router;
