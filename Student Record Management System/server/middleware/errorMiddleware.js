import mongoose from 'mongoose';

/**
 * Handles unknown routes (404).
 */
export const notFound = (req, res) => {
  res.status(404).json({
    success: false,
    message: 'The requested route was not found',
  });
};

/**
 * Central error handler. Converts known database/library errors into clean
 * JSON responses and hides internal details for unexpected server errors.
 */
// eslint-disable-next-line no-unused-vars
export const errorHandler = (error, req, res, next) => {
  // If the response has already started, let Express close the connection.
  if (res.headersSent) {
    return next(error);
  }

  // 1. Duplicate key error (for example, the same rollNumber twice).
  // MongoDB error code 11000 is raised by the unique index on rollNumber.
  if (error.code === 11000) {
    const duplicatedField =
      Object.keys(error.keyValue || {})[0] || Object.keys(error.keyPattern || {})[0] || 'field';

    return res.status(409).json({
      success: false,
      message: `A student with this ${duplicatedField} already exists`,
      errors: {
        [duplicatedField]: `This ${duplicatedField} is already in use`,
      },
    });
  }

  // 2. Mongoose schema validation errors.
  if (error instanceof mongoose.Error.ValidationError) {
    const errors = {};
    for (const [field, detail] of Object.entries(error.errors)) {
      // A CastError wrapped inside a ValidationError (for example a text value
      // sent for the numeric "semester" field) gets a clean, readable message.
      if (detail.name === 'CastError' && detail.kind === 'Number') {
        const fieldLabel = field.charAt(0).toUpperCase() + field.slice(1);
        errors[field] = `${fieldLabel} must be a valid number`;
      } else {
        errors[field] = detail.message;
      }
    }

    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors,
    });
  }

  // 3. Invalid ObjectId or other casting error (defence in depth: the route
  // middleware already checks ":id", this also covers body fields).
  if (error instanceof mongoose.Error.CastError) {
    // Numeric fields (semester) get a validation-style message instead of the
    // raw Mongoose cast details.
    if (error.kind === 'Number') {
      const fieldLabel = error.path ? error.path.charAt(0).toUpperCase() + error.path.slice(1) : 'Value';
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: {
          [error.path]: `${fieldLabel} must be a valid number`,
        },
      });
    }

    return res.status(400).json({
      success: false,
      message: `Invalid value for ${error.path}`,
    });
  }

  // 4. Malformed JSON body rejected by express.json().
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      message: 'Invalid JSON in request body',
    });
  }

  // 5. Request body larger than the configured limit.
  if (error.type === 'entity.too.large') {
    return res.status(413).json({
      success: false,
      message: 'Request body is too large',
    });
  }

  // 6. Database connection/network failures.
  const databaseErrorNames = [
    'MongooseServerSelectionError',
    'MongoNetworkError',
    'MongoNetworkTimeoutError',
    'MongoNotConnectedError',
  ];
  if (databaseErrorNames.includes(error.name) && error.statusCode === undefined) {
    console.error('Database connection error:', error.message);
    return res.status(503).json({
      success: false,
      message: 'Database is currently unavailable. Please try again later.',
    });
  }

  // 7. Any other error.
  const statusCode = error.statusCode || error.status || 500;
  const isServerError = statusCode >= 500;

  if (isServerError) {
    // Log the real error on the server, but never send it to the client.
    console.error('Unexpected server error:', error);
  }

  return res.status(statusCode).json({
    success: false,
    message: isServerError ? 'Internal server error' : error.message || 'Request failed',
  });
};
