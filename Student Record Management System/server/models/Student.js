import mongoose from 'mongoose';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ROLL_NUMBER_REGEX = /^[A-Z0-9-]+$/;
const CONTACT_NUMBER_REGEX = /^\+?[0-9\s()-]{7,20}$/;

/**
 * A student record stored in the "students" collection.
 * Field-level validators reject bad data before it reaches MongoDB.
 */
const studentSchema = new mongoose.Schema(
  {
    studentName: {
      type: String,
      required: [true, 'Student name is required'],
      trim: true,
      minlength: [2, 'Student name must be at least 2 characters long'],
      maxlength: [100, 'Student name cannot exceed 100 characters'],
    },
    rollNumber: {
      type: String,
      required: [true, 'Roll number is required'],
      // "unique: true" creates a unique index in MongoDB, so duplicate roll
      // numbers are blocked by the database itself, not only by app checks.
      unique: true,
      trim: true,
      uppercase: true,
      minlength: [3, 'Roll number must be at least 3 characters long'],
      maxlength: [30, 'Roll number cannot exceed 30 characters'],
      match: [ROLL_NUMBER_REGEX, 'Roll number may only contain letters, numbers, and hyphens'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      trim: true,
      lowercase: true,
      maxlength: [254, 'Email cannot exceed 254 characters'],
      match: [EMAIL_REGEX, 'Please provide a valid email address'],
    },
    department: {
      type: String,
      required: [true, 'Department is required'],
      trim: true,
      minlength: [2, 'Department must be at least 2 characters long'],
      maxlength: [100, 'Department cannot exceed 100 characters'],
    },
    semester: {
      type: Number,
      required: [true, 'Semester is required'],
      min: [1, 'Semester must be between 1 and 8'],
      max: [8, 'Semester must be between 1 and 8'],
      validate: {
        validator: Number.isInteger,
        message: 'Semester must be a whole number',
      },
    },
    section: {
      type: String,
      required: [true, 'Section is required'],
      trim: true,
      uppercase: true,
      maxlength: [10, 'Section cannot exceed 10 characters'],
    },
    contactNumber: {
      type: String,
      required: [true, 'Contact number is required'],
      trim: true,
      match: [CONTACT_NUMBER_REGEX, 'Please provide a valid contact number (7-20 digits, optional leading +)'],
    },
    address: {
      type: String,
      required: [true, 'Address is required'],
      trim: true,
      minlength: [3, 'Address must be at least 3 characters long'],
      maxlength: [300, 'Address cannot exceed 300 characters'],
    },
  },
  {
    // Adds createdAt and updatedAt automatically.
    timestamps: true,
    versionKey: false,
  }
);

const Student = mongoose.model('Student', studentSchema);

export default Student;
