function notFound(req, res) {
  res.status(404).json({ success: false, message: 'Route not found' });
}

// Never leak internals to clients in production
function errorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
  console.error(err.stack || err);
  if (res.headersSent) return next(err);
  const status = err.status || err.statusCode || 500;
  res.status(status).json({
    success: false,
    message: status >= 500 ? 'Something went wrong. Please try again.' : err.message,
    ...(process.env.NODE_ENV !== 'production' && { error: err.message })
  });
}

module.exports = { notFound, errorHandler };
