import { Router } from 'express';
import {
  createStudent,
  getAllStudents,
  getStudentById,
  updateStudent,
  deleteStudent,
  searchStudents,
} from '../controllers/studentController.js';
import { validateObjectId } from '../middleware/validateObjectId.js';

const router = Router();

// NOTE: /search must be declared before /:id so Express does not treat the
// word "search" as an ObjectId.
router.get('/search', searchStudents);

router.route('/').post(createStudent).get(getAllStudents);

router
  .route('/:id')
  .get(validateObjectId('id'), getStudentById)
  .put(validateObjectId('id'), updateStudent)
  .delete(validateObjectId('id'), deleteStudent);

export default router;
