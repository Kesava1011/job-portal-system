// Centralized error handling middleware
function errorHandler(err, req, res, next) {
  console.error('Unhandled Application Error:', err);

  let statusCode = res.statusCode !== 200 ? res.statusCode : 500;
  let message = err.message || 'Internal Server Error';

  if (err.name === 'MulterError' || message.includes('Invalid file format')) {
    statusCode = 400;
  } else if (message === 'Not allowed by CORS') {
    statusCode = 403;
  }

  res.status(statusCode).json({
    success: false,
    message,
    stack: process.env.NODE_ENV === 'development' ? err.stack : undefined,
  });
}

module.exports = { errorHandler };
