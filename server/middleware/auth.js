const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { queryOne } = require('../config/db');
const { AppError } = require('./errorHandler');

function sanitizeUser(user) {
  if (!user) return null;
  const {
    password_hash: _ph,
    ...safe
  } = user;
  return safe;
}

function getTokenFromRequest(req) {
  if (req.cookies && req.cookies.cc_token) {
    return req.cookies.cc_token;
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

async function loadUserById(userId) {
  const user = await queryOne(
    `SELECT u.id, u.full_name, u.email, u.roll_number, u.role, u.department_id,
            d.name AS department_name, d.code AS department_code,
            u.avatar_color, u.bio, u.phone, u.is_active, u.created_at
     FROM users u
     LEFT JOIN departments d ON d.id = u.department_id
     WHERE u.id = ?`,
    [userId]
  );
  return sanitizeUser(user);
}

function authenticate(req, _res, next) {
  let decoded;
  try {
    const token = getTokenFromRequest(req);
    if (!token) {
      return next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
    }

    decoded = jwt.verify(token, env.jwtSecret);
  } catch (err) {
    return next(new AppError('Invalid or expired session', 401, 'INVALID_TOKEN'));
  }
  return loadUserById(decoded.userId).then((user) => {
    if (!user) return next(new AppError('User account no longer exists', 401, 'UNAUTHORIZED'));
    if (!user.is_active) return next(new AppError('Your account has been deactivated. Contact admin.', 403, 'ACCOUNT_DISABLED'));
    req.user = user;
    return next();
  }).catch((err) => next(err));
}

function optionalAuth(req, _res, next) {
  let decoded;
  try {
    const token = getTokenFromRequest(req);
    if (!token) {
      req.user = null;
      return next();
    }
    decoded = jwt.verify(token, env.jwtSecret);
  } catch {
    req.user = null;
    return next();
  }
  return loadUserById(decoded.userId).then((user) => {
    req.user = user && user.is_active ? user : null;
    return next();
  }).catch(next);
}

function authorize(...roles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
    }
    if (!roles.includes(req.user.role)) {
      return next(new AppError('You do not have permission to perform this action', 403, 'FORBIDDEN'));
    }
    return next();
  };
}

module.exports = {
  authenticate,
  optionalAuth,
  authorize,
  sanitizeUser
};
