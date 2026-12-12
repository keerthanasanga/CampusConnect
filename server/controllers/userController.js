const { wrapHandlers } = require('../middleware/asyncHandler');
const bcrypt = require('bcryptjs');
const userModel = require('../models/userModel');
const { AppError } = require('../middleware/errorHandler');

async function getProfile(req, res) {
  return res.json({
    success: true,
    data: { user: req.user }
  });
}

async function updateProfile(req, res, next) {
  try {
    const { fullName, phone, bio, departmentId } = req.body;
    const updated = await userModel.updateProfile(req.user.id, {
      fullName,
      phone,
      bio,
      departmentId: departmentId ? Number(departmentId) : undefined
    });
    return res.json({
      success: true,
      message: 'Profile updated successfully',
      data: { user: updated }
    });
  } catch (err) {
    return next(err);
  }
}

async function changePassword(req, res, next) {
  try {
    const { currentPassword, newPassword } = req.body;
    const userWithHash = await userModel.findByEmailWithPassword(req.user.email);
    const valid = await bcrypt.compare(currentPassword, userWithHash.password_hash);
    if (!valid) {
      return next(new AppError('Current password is incorrect', 400, 'WRONG_PASSWORD'));
    }

    const nextHash = await bcrypt.hash(newPassword, 10);
    await userModel.updatePassword(req.user.id, nextHash);
    return res.json({
      success: true,
      message: 'Password changed successfully'
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = wrapHandlers({
  getProfile,
  updateProfile,
  changePassword
});
