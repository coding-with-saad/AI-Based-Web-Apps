import mongoose from 'mongoose';
import Student from '../models/Student.js';

// Fields a client is allowed to set or change.
const EDITABLE_FIELDS = [
  'studentName',
  'rollNumber',
  'email',
  'department',
  'semester',
  'section',
  'contactNumber',
  'address',
];

/**
 * Escape characters that have special meaning in a regular expression so that
 * user input is matched as plain text during search.
 */
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * POST /api/students
 * Create a new student record.
 */
export const createStudent = async (req, res, next) => {
  try {
    const student = await Student.create(req.body);

    return res.status(201).json({
      success: true,
      message: 'Student created successfully',
      data: student,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/students
 * Retrieve all students (newest first).
 */
export const getAllStudents = async (req, res, next) => {
  try {
    const students = await Student.find().sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: students.length,
      data: students,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/students/search?name=Ali&rollNumber=FA22
 * Search by name and/or roll number (case-insensitive partial match).
 * Must be declared before GET /:id so "search" is not treated as an id.
 */
export const searchStudents = async (req, res, next) => {
  try {
    const { name, rollNumber } = req.query;

    if (name === undefined && rollNumber === undefined) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a "name" or "rollNumber" query parameter',
      });
    }

    const filter = {};

    if (name !== undefined) {
      if (typeof name !== 'string' || name.trim() === '') {
        return res.status(400).json({
          success: false,
          message: 'The "name" query parameter must be a non-empty string',
        });
      }
      filter.studentName = { $regex: escapeRegex(name.trim()), $options: 'i' };
    }

    if (rollNumber !== undefined) {
      if (typeof rollNumber !== 'string' || rollNumber.trim() === '') {
        return res.status(400).json({
          success: false,
          message: 'The "rollNumber" query parameter must be a non-empty string',
        });
      }
      filter.rollNumber = { $regex: escapeRegex(rollNumber.trim()), $options: 'i' };
    }

    const students = await Student.find(filter).sort({ studentName: 1 });

    return res.status(200).json({
      success: true,
      count: students.length,
      data: students,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/students/:id
 * Retrieve a single student by its MongoDB ObjectId.
 */
export const getStudentById = async (req, res, next) => {
  try {
    const student = await Student.findById(req.params.id);

    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Student not found',
      });
    }

    return res.status(200).json({
      success: true,
      data: student,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * PUT /api/students/:id
 * Update a student record. Only known fields are accepted.
 */
export const updateStudent = async (req, res, next) => {
  try {
    const updates = {};

    for (const field of EDITABLE_FIELDS) {
      if (req.body !== null && typeof req.body === 'object' && req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No valid fields were provided to update',
      });
    }

    const student = await Student.findByIdAndUpdate(req.params.id, updates, {
      returnDocument: 'after', // return the updated document instead of the old one
      runValidators: true, // apply schema validation rules to the update
      context: 'query',
    });

    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Student not found',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Student updated successfully',
      data: student,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * DELETE /api/students/:id
 * Delete a student record.
 */
export const deleteStudent = async (req, res, next) => {
  try {
    const student = await Student.findByIdAndDelete(req.params.id);

    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Student not found',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Student deleted successfully',
      data: student,
    });
  } catch (error) {
    return next(error);
  }
};
