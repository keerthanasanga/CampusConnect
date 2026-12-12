const rateLimit = require('express-rate-limit');

const isTest = () => process.env.NODE_ENV === 'test';

function createLimiter({ windowMs, max, message, code }) {
  return rateLimit({
    windowMs,
    max: () => (isTest() ? 10000 : max),
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        error: {
          code: code || 'RATE_LIMITED',
          message
        }
      });
    }
  });
}

const loginLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  code: 'LOGIN_RATE_LIMIT',
  message: 'Too many login attempts. Please wait 15 minutes and try again.'
});

const complaintSubmitLimiter = createLimiter({
  windowMs: 60 * 60 * 1000,
  max: 20,
  code: 'COMPLAINT_RATE_LIMIT',
  message: 'Too many complaints submitted in a short window. Please wait before submitting another.'
});

const apiLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 600,
  code: 'API_RATE_LIMIT',
  message: 'Too many requests from this IP. Please slow down.'
});

module.exports = {
  loginLimiter,
  complaintSubmitLimiter,
  apiLimiter
};
