const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');
const cors = require('cors');
const helmet = require('helmet');
const env = require('./config/env');
const { initDatabase, queryOne } = require('./config/db');
const { optionalAuth } = require('./middleware/auth');
const { AppError } = require('./middleware/errorHandler');
const { apiLimiter } = require('./middleware/rateLimit');
const { notFoundApiHandler, errorHandler } = require('./middleware/errorHandler');

const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const complaintRoutes = require('./routes/complaintRoutes');
const noticeRoutes = require('./routes/noticeRoutes');
const eventRoutes = require('./routes/eventRoutes');
const lostFoundRoutes = require('./routes/lostFoundRoutes');
const pollRoutes = require('./routes/pollRoutes');
const adminRoutes = require('./routes/adminRoutes');
const publicRoutes = require('./routes/publicRoutes');

function createApp() {
  initDatabase();

  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", 'https://cdn.jsdelivr.net'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://cdn.jsdelivr.net', 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://cdn.jsdelivr.net', 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
          connectSrc: ["'self'"]
        }
      },
      crossOriginEmbedderPolicy: false
    })
  );

  app.use(
    cors({
      origin: env.nodeEnv === 'production' ? env.appUrl : true,
      credentials: true
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());

  // Static files for uploads and frontend client
  const uploadsPath = path.resolve(process.cwd(), env.uploadDir);
  const clientPath = path.resolve(process.cwd(), 'client');
  app.use('/uploads', (req, res, next) => {
    const fileName = path.posix.basename(req.path);
    Promise.resolve(queryOne('SELECT poster_id FROM lost_found_items WHERE photo_path = ?', [`/uploads/${fileName}`]))
      .then((item) => {
        if (!item) return next();
        return optionalAuth(req, res, (err) => {
          if (err) return next(err);
          const canView = req.user
            && (req.user.role === 'faculty' || Number(req.user.id) === Number(item.poster_id));
          if (!canView) {
            return next(new AppError('Only the report owner or faculty can view this photo', 403, 'FORBIDDEN'));
          }
          return next();
        });
      })
      .catch(next);
  });
  app.use('/uploads', express.static(uploadsPath));
  app.use(express.static(clientPath));

  // Health endpoint
  app.get('/api/v1/health', (_req, res) => {
    res.json({
      success: true,
      data: {
        status: 'ok',
        service: 'Campus Connect API',
        collegeName: env.collegeName
      }
    });
  });

  // Rate-limited API routes
  app.use('/api/v1', apiLimiter);
  app.use('/api/v1/public', publicRoutes);
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/users', userRoutes);
  app.use('/api/v1/complaints', complaintRoutes);
  app.use('/api/v1/notices', noticeRoutes);
  app.use('/api/v1/events', eventRoutes);
  app.use('/api/v1/lost-found', lostFoundRoutes);
  app.use('/api/v1/polls', pollRoutes);
  app.use('/api/v1/admin', adminRoutes);

  // Unknown API routes -> JSON 404
  app.use('/api', notFoundApiHandler);

  // Unknown frontend pages -> 404.html
  app.use((req, res) => {
    res.status(404).sendFile(path.join(clientPath, '404.html'));
  });

  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
