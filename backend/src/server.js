const express = require('express');
const cors = require('cors');
const path = require('path');
const config = require('./config/config');
const db = require('./config/db');
const { setupDatabase } = require('./models/initDb');
const { errorHandler } = require('./middleware/errorMiddleware');

// Route imports
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const jobRoutes = require('./routes/jobRoutes');
const applicationRoutes = require('./routes/applicationRoutes');
const companyRoutes = require('./routes/companyRoutes');
const resumeRoutes = require('./routes/resumeRoutes');
const recommendationRoutes = require('./routes/recommendationRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const adminRoutes = require('./routes/adminRoutes');

const app = express();
app.set('trust proxy', 1);

// Middlewares
const allowedOrigins = (config.corsOrigin || '*')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

if (config.nodeEnv === 'production' && allowedOrigins.includes('*')) {
  console.warn('⚠️ [Security] CORS_ORIGIN / FRONTEND_URL is not restricted in production (currently allows *).');
}

function isOriginAllowed(origin) {
  if (!origin || allowedOrigins.includes('*')) return true;
  const normalized = origin.replace(/\/+$/, '');
  return allowedOrigins.some((pattern) => {
    if (pattern === normalized) return true;
    if (pattern.includes('*')) {
      const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
      return new RegExp(`^${escaped}$`).test(normalized);
    }
    return false;
  });
}

app.use(cors({
  origin: (origin, callback) => {
    if (isOriginAllowed(origin)) {
      return callback(null, true);
    }
    return callback(new Error('Not allowed by CORS'));
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  exposedHeaders: ['Content-Disposition'],
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve only public image assets (avatars/logos) statically; block direct unauthenticated access to resumes
const uploadsRoot = config.uploadDir;
app.use('/uploads', (req, res, next) => {
  if (!/\.(png|jpg|jpeg|webp)$/i.test(req.path)) {
    return res.status(403).json({ success: false, message: 'Forbidden: Direct access to uploaded documents is disabled. Use authenticated API endpoints.' });
  }
  next();
}, express.static(uploadsRoot));

// Health check endpoint (non-sensitive status & DB driver diagnostics)
app.get('/api/health', async (req, res) => {
  let dbConnected = false;
  try {
    await db.query('SELECT 1');
    dbConnected = true;
  } catch {
    dbConnected = false;
  }

  res.status(dbConnected ? 200 : 503).json({
    status: dbConnected ? 'online' : 'degraded',
    system: 'Job Portal System API',
    version: '1.0.0',
    database: {
      driver: db.getDriver() || 'uninitialized',
      connected: dbConnected,
    },
    timestamp: new Date().toISOString(),
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/jobs', jobRoutes);
app.use('/api/applications', applicationRoutes);
app.use('/api/companies', companyRoutes);
app.use('/api/resumes', resumeRoutes);
app.use('/api/recommendations', recommendationRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/admin', adminRoutes);

// Error Handler
app.use(errorHandler);

// Start Server
async function startServer() {
  try {
    console.log('🚀 Initializing Job Portal Database...');
    await setupDatabase();

    const PORT = config.port;
    app.listen(PORT, () => {
      console.log(`\n======================================================`);
      console.log(`🌟 Job Portal API Server is running on port ${PORT}!`);
      console.log(`🌐 Base URL: http://localhost:${PORT}`);
      console.log(`🩺 Health check: http://localhost:${PORT}/api/health`);
      console.log(`======================================================\n`);
    });
  } catch (error) {
    console.error('❌ Failed to start server:', error);
    process.exit(1);
  }
}

startServer();

module.exports = app;
