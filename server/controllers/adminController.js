const { wrapHandlers } = require('../middleware/asyncHandler');
const bcrypt = require('bcryptjs');
const { queryOne } = require('../config/db');
const userModel = require('../models/userModel');
const departmentModel = require('../models/departmentModel');
const categoryModel = require('../models/categoryModel');
const complaintModel = require('../models/complaintModel');
const { AppError } = require('../middleware/errorHandler');

async function getDashboardStats(_req, res) {
  const complaintStats = await complaintModel.getComplaintStats();
  const counts = await queryOne(`
    SELECT
      (SELECT COUNT(*) FROM users) AS total_users,
      (SELECT COUNT(*) FROM users WHERE role = 'student') AS student_count,
      (SELECT COUNT(*) FROM users WHERE role = 'faculty') AS faculty_count,
      (SELECT COUNT(*) FROM departments) AS department_count,
      (SELECT COUNT(*) FROM categories WHERE is_active = 1) AS category_count,
      (SELECT COUNT(*) FROM notices) AS notice_count,
      (SELECT COUNT(*) FROM events) AS event_count,
      (SELECT COUNT(*) FROM polls WHERE is_active = 1) AS active_polls
  `);

  return res.json({
    success: true,
    data: {
      complaints: complaintStats,
      counts
    }
  });
}

async function listUsers(req, res) {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const result = await userModel.listUsers({
    search: req.query.search || '',
    role: req.query.role || '',
    departmentId: req.query.departmentId || '',
    page,
    limit
  });
  return res.json({ success: true, data: result });
}

async function createStaffUser(req, res, next) {
  try {
    const { fullName, email, password, role, departmentId, rollNumber } = req.body;
    const existing = await userModel.findByEmailWithPassword(email);
    if (existing) {
      return next(new AppError('Email already exists', 409, 'EMAIL_EXISTS'));
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await userModel.createUser({
      fullName,
      email,
      rollNumber: rollNumber || null,
      passwordHash,
      role,
      departmentId: departmentId ? Number(departmentId) : null
    });
    return res.status(201).json({
      success: true,
      message: `${role} user created`,
      data: { user }
    });
  } catch (err) {
    return next(err);
  }
}

async function updateUser(req, res, next) {
  try {
    const userId = Number(req.params.id);
    if (userId === req.user.id && req.body.isActive === false) {
      return next(new AppError('You cannot deactivate your own admin account', 400, 'SELF_DEACTIVATE'));
    }
    const updated = await userModel.adminUpdateUser(userId, {
      role: req.body.role,
      departmentId: req.body.departmentId !== undefined ? (req.body.departmentId ? Number(req.body.departmentId) : null) : undefined,
      isActive: req.body.isActive
    });
    if (!updated) {
      return next(new AppError('User not found', 404, 'USER_NOT_FOUND'));
    }
    return res.json({
      success: true,
      message: 'User updated successfully',
      data: { user: updated }
    });
  } catch (err) {
    return next(err);
  }
}

async function listDepartments(_req, res) {
  return res.json({
    success: true,
    data: { departments: await departmentModel.listDepartments() }
  });
}

async function createDepartment(req, res, next) {
  try {
    const { name, code, description, contactEmail } = req.body;
    const dup = await departmentModel.findByNameOrCode(name, code);
    if (dup) {
      return next(new AppError('Department name or code already exists', 409, 'DEPARTMENT_EXISTS'));
    }
    const department = await departmentModel.createDepartment({
      name,
      code,
      description: description || '',
      contactEmail: contactEmail || ''
    });
    return res.status(201).json({
      success: true,
      message: 'Department created',
      data: { department }
    });
  } catch (err) {
    return next(err);
  }
}

async function updateDepartment(req, res, next) {
  try {
    const updated = await departmentModel.updateDepartment(Number(req.params.id), req.body);
    if (!updated) {
      return next(new AppError('Department not found', 404, 'DEPARTMENT_NOT_FOUND'));
    }
    return res.json({ success: true, message: 'Department updated', data: { department: updated } });
  } catch (err) {
    return next(err);
  }
}

async function deleteDepartment(req, res, next) {
  try {
    const deleted = await departmentModel.deleteDepartment(Number(req.params.id));
    if (!deleted) {
      return next(new AppError('Department not found', 404, 'DEPARTMENT_NOT_FOUND'));
    }
    return res.json({ success: true, message: 'Department deleted' });
  } catch (err) {
    return next(err);
  }
}

async function listCategories(_req, res) {
  return res.json({
    success: true,
    data: { categories: await categoryModel.listCategories() }
  });
}

async function createCategory(req, res, next) {
  try {
    const { name, description, defaultDepartmentId, icon, isActive } = req.body;
    if (await categoryModel.findByName(name)) {
      return next(new AppError('Category already exists', 409, 'CATEGORY_EXISTS'));
    }
    const category = await categoryModel.createCategory({
      name,
      description: description || '',
      defaultDepartmentId: defaultDepartmentId ? Number(defaultDepartmentId) : null,
      icon: icon || 'bi-chat-square-text',
      isActive: isActive !== undefined ? Boolean(isActive) : true
    });
    return res.status(201).json({ success: true, message: 'Category created', data: { category } });
  } catch (err) {
    return next(err);
  }
}

async function updateCategory(req, res, next) {
  try {
    const updated = await categoryModel.updateCategory(Number(req.params.id), req.body);
    if (!updated) {
      return next(new AppError('Category not found', 404, 'CATEGORY_NOT_FOUND'));
    }
    return res.json({ success: true, message: 'Category updated', data: { category: updated } });
  } catch (err) {
    return next(err);
  }
}

async function deleteCategory(req, res, next) {
  try {
    const deleted = await categoryModel.deleteCategory(Number(req.params.id));
    if (!deleted) {
      return next(new AppError('Category not found', 404, 'CATEGORY_NOT_FOUND'));
    }
    return res.json({ success: true, message: 'Category deleted' });
  } catch (err) {
    return next(err);
  }
}

module.exports = wrapHandlers({
  getDashboardStats,
  listUsers,
  createStaffUser,
  updateUser,
  listDepartments,
  createDepartment,
  updateDepartment,
  deleteDepartment,
  listCategories,
  createCategory,
  updateCategory,
  deleteCategory
});
