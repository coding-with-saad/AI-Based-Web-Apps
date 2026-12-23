import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import app from '../app.js';
import { connectDB, disconnectDB } from '../config/db.js';
import Student from '../models/Student.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env'), quiet: true });

/**
 * Integration tests: they start the real Express app and talk to a real
 * MongoDB test database through Mongoose. No mocked database is used.
 *
 * The test database is derived from MONGODB_URI (database name gets the
 * suffix "_test") unless MONGODB_URI_TEST is provided explicitly.
 */
function getTestUri() {
  if (process.env.MONGODB_URI_TEST) {
    return process.env.MONGODB_URI_TEST;
  }

  const uri = process.env.MONGODB_URI;
  if (!uri || uri === 'your_mongodb_connection_string') {
    throw new Error(
      'MONGODB_URI is not configured. Copy server/.env.example to server/.env before running tests.'
    );
  }

  return uri.replace(/\/[^/?]*(\?|$)/, '/student_record_management_test$1');
}

const validStudent = (overrides = {}) => ({
  studentName: 'Ali Hassan',
  rollNumber: 'FA22-BCS-001',
  email: 'ali.hassan@example.com',
  department: 'Computer Science',
  semester: 5,
  section: 'A',
  contactNumber: '0300-1234567',
  address: 'House 12, Street 4, F-8/3, Islamabad',
  ...overrides,
});

let server;
let baseUrl;

const request = async (method, path = '', body) => {
  const options = { method, headers: {} };

  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = typeof body === 'string' ? body : JSON.stringify(body);
  }

  const response = await fetch(`${baseUrl}${path}`, options);
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  return { status: response.status, body: json };
};

const createStudent = async (overrides) => {
  const { status, body } = await request('POST', '', validStudent(overrides));
  assert.equal(status, 201, `Expected 201 but got ${status}: ${JSON.stringify(body)}`);
  return body.data;
};

before(async () => {
  await connectDB(getTestUri());

  // Safety guard: refuse to run against anything that is not clearly a test DB.
  if (!/test/i.test(mongoose.connection.name)) {
    throw new Error(
      `Refusing to run tests against database "${mongoose.connection.name}" because its name does not contain "test".`
    );
  }

  await Student.deleteMany({});

  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}/api/students`;
});

beforeEach(async () => {
  await Student.deleteMany({});
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.connection.dropDatabase();
  await disconnectDB();
});

test('POST /api/students creates a student and trims/normalizes fields', async () => {
  const { status, body } = await request('POST', '', {
    ...validStudent(),
    studentName: '  Ali Hassan  ',
    rollNumber: '  fa22-bcs-001  ',
    email: '  ALI.HASSAN@Example.com ',
    section: ' a ',
  });

  assert.equal(status, 201);
  assert.equal(body.success, true);
  assert.ok(body.data._id);
  assert.equal(body.data.studentName, 'Ali Hassan');
  assert.equal(body.data.rollNumber, 'FA22-BCS-001');
  assert.equal(body.data.email, 'ali.hassan@example.com');
  assert.equal(body.data.section, 'A');
  assert.ok(body.data.createdAt);
  assert.ok(body.data.updatedAt);

  const saved = await Student.findById(body.data._id);
  assert.ok(saved, 'Student should actually be stored in MongoDB');
});

test('POST /api/students rejects a duplicate roll number (case-insensitive)', async () => {
  await createStudent();

  const { status, body } = await request('POST', '', validStudent({ rollNumber: 'fa22-bcs-001' }));

  assert.equal(status, 409);
  assert.equal(body.success, false);
  assert.match(body.message, /rollNumber/i);
  assert.equal(await Student.countDocuments(), 1);

  const database = mongoose.connection.db;
  const indexes = await database.collection('students').indexes();
  const uniqueRollIndex = indexes.find((index) => index.key.rollNumber === 1 && index.unique);
  assert.ok(uniqueRollIndex, 'rollNumber should have a unique index at the database level');
});

test('POST /api/students returns validation errors for a missing or invalid body', async () => {
  const missing = await request('POST', '', {});
  assert.equal(missing.status, 400);
  assert.equal(missing.body.message, 'Validation failed');
  for (const field of [
    'studentName',
    'rollNumber',
    'email',
    'department',
    'semester',
    'section',
    'contactNumber',
    'address',
  ]) {
    assert.ok(missing.body.errors[field], `Expected a validation message for ${field}`);
  }

  const invalid = await request(
    'POST',
    '',
    validStudent({
      email: 'not-an-email',
      semester: 9,
      rollNumber: 'bad roll!',
      contactNumber: 'abc',
    })
  );
  assert.equal(invalid.status, 400);
  assert.ok(invalid.body.errors.email);
  assert.ok(invalid.body.errors.semester);
  assert.ok(invalid.body.errors.rollNumber);
  assert.ok(invalid.body.errors.contactNumber);
  assert.equal(await Student.countDocuments(), 0);

  const castError = await request(
    'POST',
    '',
    validStudent({
      semester: 'not-a-number',
    })
  );
  assert.equal(castError.status, 400);
  assert.equal(castError.body.message, 'Validation failed');
  assert.match(castError.body.errors.semester, /valid number/i);
});

test('POST /api/students rejects malformed JSON with a clean 400 response', async () => {
  const { status, body } = await request('POST', '', '{"studentName": "Ali"');
  assert.equal(status, 400);
  assert.equal(body.success, false);
  assert.match(body.message, /Invalid JSON/i);
});

test('GET /api/students returns all students', async () => {
  await createStudent({ rollNumber: 'FA22-BCS-001', studentName: 'Ali Hassan' });
  await createStudent({ rollNumber: 'FA22-BCS-002', studentName: 'Ayesha Khan' });

  const { status, body } = await request('GET', '');

  assert.equal(status, 200);
  assert.equal(body.success, true);
  assert.equal(body.count, 2);
  assert.equal(body.data.length, 2);
  assert.deepEqual(
    body.data.map((student) => student.rollNumber).sort(),
    ['FA22-BCS-001', 'FA22-BCS-002']
  );
});

test('GET /api/students/:id returns one student, 400 for invalid id, 404 when missing', async () => {
  const created = await createStudent();

  const found = await request('GET', `/${created._id}`);
  assert.equal(found.status, 200);
  assert.equal(found.body.data.rollNumber, 'FA22-BCS-001');

  const invalid = await request('GET', '/not-a-valid-id');
  assert.equal(invalid.status, 400);
  assert.match(invalid.body.message, /not a valid MongoDB ObjectId/i);

  const missing = await request('GET', `/${new mongoose.Types.ObjectId()}`);
  assert.equal(missing.status, 404);
  assert.equal(missing.body.message, 'Student not found');
});

test('PUT /api/students/:id updates a student and validates the new values', async () => {
  const created = await createStudent();

  const updated = await request('PUT', `/${created._id}`, {
    studentName: 'Ali Hassan Updated',
    semester: 6,
    address: 'New Address, Lahore',
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.data.studentName, 'Ali Hassan Updated');
  assert.equal(updated.body.data.semester, 6);
  assert.equal(updated.body.data.address, 'New Address, Lahore');
  assert.equal(updated.body.data.rollNumber, 'FA22-BCS-001');

  const invalidValues = await request('PUT', `/${created._id}`, { email: 'wrong', semester: 0 });
  assert.equal(invalidValues.status, 400);
  assert.ok(invalidValues.body.errors.email);
  assert.ok(invalidValues.body.errors.semester);

  const emptyBody = await request('PUT', `/${created._id}`, {});
  assert.equal(emptyBody.status, 400);

  const invalidId = await request('PUT', '/invalid-id', { semester: 6 });
  assert.equal(invalidId.status, 400);

  const missing = await request('PUT', `/${new mongoose.Types.ObjectId()}`, { semester: 6 });
  assert.equal(missing.status, 404);
});

test('PUT /api/students/:id rejects a roll number that belongs to another student', async () => {
  await createStudent({ rollNumber: 'FA22-BCS-001' });
  const second = await createStudent({ rollNumber: 'FA22-BCS-002', studentName: 'Ayesha Khan' });

  const { status, body } = await request('PUT', `/${second._id}`, { rollNumber: 'FA22-BCS-001' });

  assert.equal(status, 409);
  assert.match(body.message, /rollNumber/i);
  assert.equal((await Student.findById(second._id)).rollNumber, 'FA22-BCS-002');
});

test('DELETE /api/students/:id deletes a student, 404 when missing, 400 for invalid id', async () => {
  const created = await createStudent();

  const deleted = await request('DELETE', `/${created._id}`);
  assert.equal(deleted.status, 200);
  assert.equal(deleted.body.data.rollNumber, 'FA22-BCS-001');
  assert.equal(await Student.countDocuments(), 0);

  const again = await request('DELETE', `/${created._id}`);
  assert.equal(again.status, 404);

  const invalidId = await request('DELETE', '/not-an-id');
  assert.equal(invalidId.status, 400);
});

test('GET /api/students/search finds students by name (case-insensitive, partial)', async () => {
  await createStudent({ rollNumber: 'FA22-BCS-001', studentName: 'Ali Hassan' });
  await createStudent({ rollNumber: 'FA22-BCS-002', studentName: 'Ayesha Khan' });
  await createStudent({ rollNumber: 'FA22-BCS-003', studentName: 'Khalid Ali' });

  const { status, body } = await request('GET', '/search?name=ali');

  assert.equal(status, 200);
  assert.equal(body.count, 2);
  assert.deepEqual(
    body.data.map((student) => student.studentName).sort(),
    ['Ali Hassan', 'Khalid Ali']
  );
});

test('GET /api/students/search finds students by roll number', async () => {
  await createStudent({ rollNumber: 'FA22-BCS-001', studentName: 'Ali Hassan' });
  await createStudent({ rollNumber: 'FA22-BCS-002', studentName: 'Ayesha Khan' });
  await createStudent({ rollNumber: 'SP23-BSE-014', studentName: 'Muhammad Usman' });

  const { status, body } = await request('GET', '/search?rollNumber=bcS-00');

  assert.equal(status, 200);
  assert.equal(body.count, 2);
  assert.deepEqual(
    body.data.map((student) => student.rollNumber).sort(),
    ['FA22-BCS-001', 'FA22-BCS-002']
  );

  const combined = await request('GET', '/search?name=ayesha&rollNumber=001');
  assert.equal(combined.status, 200);
  assert.equal(combined.body.count, 0);

  const combinedMatch = await request('GET', '/search?name=ayesha&rollNumber=002');
  assert.equal(combinedMatch.status, 200);
  assert.equal(combinedMatch.body.count, 1);
});

test('GET /api/students/search validates query parameters and escapes regex characters', async () => {
  await createStudent({ rollNumber: 'FA22-BCS-001', studentName: 'Ali Hassan' });

  const noParams = await request('GET', '/search');
  assert.equal(noParams.status, 400);
  assert.match(noParams.body.message, /name.*rollNumber/i);

  const emptyName = await request('GET', '/search?name=%20%20');
  assert.equal(emptyName.status, 400);

  // ".*" must be treated as literal text, not as a regular expression.
  const regexInput = await request('GET', '/search?name=.*');
  assert.equal(regexInput.status, 200);
  assert.equal(regexInput.body.count, 0);
});

test('unknown routes return a JSON 404 response', async () => {
  const response = await fetch(`${baseUrl.replace('/api/students', '')}/api/unknown`);
  assert.equal(response.status, 404);
  const body = await response.json();
  assert.equal(body.success, false);
  assert.match(body.message, /route was not found/i);
});
