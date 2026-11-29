const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const defaultDevSecret = 'jobportal_super_secret_jwt_key_2026_college_project';
const jwtSecret = process.env.JWT_SECRET || (nodeEnv === 'production' ? '' : defaultDevSecret);

if (nodeEnv === 'production' && (!jwtSecret || jwtSecret === defaultDevSecret)) {
  throw new Error('FATAL: JWT_SECRET must be set to a strong, unique secret in production.');
}

module.exports = {
  port: process.env.PORT || 5000,
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  nodeEnv,
  corsOrigin: process.env.CORS_ORIGIN || process.env.FRONTEND_URL || '*',
  databaseUrl: process.env.DATABASE_URL || '',
  pgHost: process.env.PGHOST || 'localhost',
  pgPort: process.env.PGPORT || 5432,
  pgDatabase: process.env.PGDATABASE || 'job_portal',
  pgUser: process.env.PGUSER || 'postgres',
  pgPassword: process.env.PGPASSWORD || 'postgres',
  pgSsl: process.env.PGSSL || '',
  allowSqliteInProd: process.env.ALLOW_SQLITE_IN_PROD === 'true',
  seedDemoData:
    process.env.SEED_DEMO_DATA !== undefined
      ? process.env.SEED_DEMO_DATA === 'true'
      : nodeEnv !== 'production',
  uploadDir: process.env.UPLOAD_DIR
    ? path.resolve(process.env.UPLOAD_DIR)
    : path.resolve(__dirname, '../../uploads'),
  smtpHost: process.env.SMTP_HOST || '',
  smtpPort: process.env.SMTP_PORT || '587',
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || '',
  smtpSecure: process.env.SMTP_SECURE || 'false',
  emailFrom: process.env.EMAIL_FROM || 'Job Portal System <no-reply@jobportal.com>',
};
