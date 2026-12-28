const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT, 10) || 5000,
  appUrl: process.env.APP_URL || 'http://localhost:5000',
  collegeName: process.env.COLLEGE_NAME || 'Crestview Institute of Technology',
  dbEngine: (process.env.DB_ENGINE || 'sqlite').toLowerCase(),
  turso: {
  url: process.env.TURSO_DATABASE_URL || '',
  authToken: process.env.TURSO_AUTH_TOKEN || ''
},
  dbPath: process.env.DB_PATH || path.resolve(process.cwd(), 'server/data/campusconnect.db'),
  mysql: {
    host: process.env.MYSQL_HOST || 'localhost',
    port: parseInt(process.env.MYSQL_PORT, 10) || 3306,
    user: process.env.MYSQL_USER || '',
    password: process.env.MYSQL_PASSWORD || '',
    database: process.env.MYSQL_DATABASE || ''
  },
  jwtSecret: process.env.JWT_SECRET || 'dev_secret_change_in_production_campus_connect',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  bootstrapAdmin: {
    fullName: process.env.BOOTSTRAP_ADMIN_NAME || 'Campus Administrator',
    email: process.env.BOOTSTRAP_ADMIN_EMAIL || '',
    password: process.env.BOOTSTRAP_ADMIN_PASSWORD || ''
  },
  uploadDir: process.env.UPLOAD_DIR || path.resolve(process.cwd(), 'uploads'),
  maxFileSizeMb: parseInt(process.env.MAX_FILE_SIZE_MB, 10) || 5,
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: parseInt(process.env.SMTP_PORT, 10) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || 'Campus Connect <noreply@crestview.edu>'
  },
  escalationDays: parseInt(process.env.ESCALATION_DAYS, 10) || 7,
  escalationCron: process.env.ESCALATION_CRON || '0 * * * *'
};

module.exports = env;
