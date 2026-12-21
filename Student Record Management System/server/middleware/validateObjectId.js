import mongoose from 'mongoose';

/**
 * Rejects requests whose ":id" route parameter is not a valid MongoDB ObjectId.
 * This prevents Mongoose CastErrors from reaching the database layer.
 */
export const validateObjectId = (paramName = 'id') => (req, res, next) => {
  const value = req.params[paramName];

  if (!mongoose.isObjectIdOrHexString(value)) {
    return res.status(400).json({
      success: false,
      message: `Invalid ${paramName}: "${value}" is not a valid MongoDB ObjectId`,
    });
  }

  return next();
};
