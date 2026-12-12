const { wrapHandlers } = require('../middleware/asyncHandler');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const userModel = require('../models/userModel');
const departmentModel = require('../models/departmentModel');
const { sanitizeUser } = require('../middleware/auth');
const { AppError } = require('../middleware/errorHandler');
const { sendPasswordResetEmail } = require('../utils/mailer');

function issueAuthCookie(res, user) {
  const token = jwt.sign(
    { userId: user.id, role: user.role },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );

  res.cookie('cc_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.cookieSecure,
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
}

async function register(req, res, next) {
  try {
    const { fullName, email, rollNumber, password, departmentId, phone } = req.body;
    const role = req.body.role || 'student';

    if (!['student', 'faculty'].includes(role)) {
      return next(new AppError('Only student and faculty accounts can self-register', 403, 'ROLE_REGISTRATION_DISABLED'));
    }
    if (role === 'faculty' && !departmentId) {
      return next(new AppError('A department is required for faculty registration', 400, 'DEPARTMENT_REQUIRED'));
    }

    const normalizedDepartmentId = departmentId ? Number(departmentId) : null;
    if (normalizedDepartmentId && !await departmentModel.findById(normalizedDepartmentId)) {
      return next(new AppError('Selected department was not found', 400, 'DEPARTMENT_NOT_FOUND'));
    }

    const existingEmail = await userModel.findByEmailWithPassword(email);
    if (existingEmail) {
      return next(new AppError('An account with this college email already exists', 409, 'EMAIL_EXISTS'));
    }

    if (role === 'student' && rollNumber) {
      const existingRoll = await userModel.findByRollNumber(rollNumber);
      if (existingRoll) {
        return next(new AppError('This roll number is already registered', 409, 'ROLL_EXISTS'));
      }
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const palette = ['#16194A', '#12B5A2', '#EF476F', '#FFB703', '#3D449B'];
    const avatarColor = palette[Math.floor(Math.random() * palette.length)];

    const user = await userModel.createUser({
      fullName,
      email,
      rollNumber: role === 'student' ? rollNumber : null,
      passwordHash,
      role,
      departmentId: normalizedDepartmentId,
      avatarColor,
      phone: phone || ''
    });

    issueAuthCookie(res, user);

    return res.status(201).json({
      success: true,
      message: 'Registration successful',
      data: { user }
    });
  } catch (err) {
    return next(err);
  }
}

async function login(req, res, next) {
  try {
    const { email, password } = req.body;
    const userWithHash = await userModel.findByEmailWithPassword(email);

    if (!userWithHash) {
      return next(new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS'));
    }

    const match = await bcrypt.compare(password, userWithHash.password_hash);
    if (!match) {
      return next(new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS'));
    }

    if (!userWithHash.is_active) {
      return next(new AppError('Your account is inactive. Please contact the administrator.', 403, 'ACCOUNT_DISABLED'));
    }

    const safeUser = sanitizeUser(userWithHash);
    issueAuthCookie(res, safeUser);

    return res.json({
      success: true,
      message: 'Login successful',
      data: { user: safeUser }
    });
  } catch (err) {
    return next(err);
  }
}

async function logout(_req, res) {
  res.clearCookie('cc_token', {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.cookieSecure
  });
  return res.json({
    success: true,
    message: 'Logged out successfully'
  });
}

async function me(req, res) {
  return res.json({
    success: true,
    data: { user: req.user }
  });
}

async function forgotPassword(req, res, next) {
  try {
    const { email } = req.body;
    const user = await userModel.findByEmailWithPassword(email);

    let devResetToken = null;
    if (user && user.is_active) {
      const rawToken = crypto.randomBytes(24).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19);

      await userModel.createPasswordReset(user.id, tokenHash, expiresAt);
      await sendPasswordResetEmail({
        to: user.email,
        fullName: user.full_name,
        resetToken: rawToken
      });

      if (env.nodeEnv === 'development' && !env.smtp.host) {
        devResetToken = rawToken;
      }
    }

    return res.json({
      success: true,
      message: 'If an account matches that email, password reset instructions have been sent.',
      ...(devResetToken ? { devResetToken } : {})
    });
  } catch (err) {
    return next(err);
  }
}

async function resetPassword(req, res, next) {
  try {
    const { token, password } = req.body;
    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');
    const resetRow = await userModel.findValidPasswordReset(tokenHash);

    if (!resetRow) {
      return next(new AppError('Reset token is invalid or has expired', 400, 'INVALID_RESET_TOKEN'));
    }

    const passwordHash = await bcrypt.hash(password, 10);
    await userModel.updatePassword(resetRow.user_id, passwordHash);
    await userModel.markPasswordResetUsed(resetRow.id);

    return res.json({
      success: true,
      message: 'Password updated successfully. You can now log in.'
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = wrapHandlers({
  register,
  login,
  logout,
  me,
  forgotPassword,
  resetPassword
});
