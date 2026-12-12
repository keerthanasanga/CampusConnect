const { validationResult } = require('express-validator');

function validateRequest(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: errors.array()[0].msg,
        details: errors.array().map((e) => ({
          field: e.path,
          message: e.msg
        }))
      }
    });
  }
  return next();
}

module.exports = { validateRequest };
