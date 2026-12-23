import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { connectDB, disconnectDB } from '../config/db.js';
import Student from '../models/Student.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env'), quiet: true });

// Ten fictional sample records for manual testing and demonstrations.
// These are real records saved to MongoDB, not fake API responses. The script
// only inserts records whose roll number is not already in the database, so it
// never overwrites or deletes existing data.
const sampleStudents = [
  {
    studentName: 'Ali Hassan',
    rollNumber: 'FA22-BCS-001',
    email: 'ali.hassan@example.com',
    department: 'Computer Science',
    semester: 5,
    section: 'A',
    contactNumber: '0300-1234567',
    address: 'House 12, Street 4, F-8/3, Islamabad',
  },
  {
    studentName: 'Ayesha Khan',
    rollNumber: 'FA22-BCS-002',
    email: 'ayesha.khan@example.com',
    department: 'Computer Science',
    semester: 5,
    section: 'A',
    contactNumber: '0301-2345678',
    address: 'Flat 5B, Gulberg III, Lahore',
  },
  {
    studentName: 'Muhammad Usman',
    rollNumber: 'SP23-BSE-014',
    email: 'muhammad.usman@example.com',
    department: 'Software Engineering',
    semester: 3,
    section: 'B',
    contactNumber: '0321-3456789',
    address: 'House 7, Model Town, Multan',
  },
  {
    studentName: 'Fatima Noor',
    rollNumber: 'SP23-BSE-015',
    email: 'fatima.noor@example.com',
    department: 'Software Engineering',
    semester: 3,
    section: 'B',
    contactNumber: '0333-4567890',
    address: 'House 22, Satellite Town, Rawalpindi',
  },
  {
    studentName: 'Hamza Tariq',
    rollNumber: 'FA21-BEE-009',
    email: 'hamza.tariq@example.com',
    department: 'Electrical Engineering',
    semester: 7,
    section: 'A',
    contactNumber: '0345-5678901',
    address: 'House 3, Johar Town, Lahore',
  },
  {
    studentName: 'Zainab Riaz',
    rollNumber: 'SP24-BCS-021',
    email: 'zainab.riaz@example.com',
    department: 'Computer Science',
    semester: 1,
    section: 'C',
    contactNumber: '0311-6789012',
    address: 'House 45, DHA Phase 5, Lahore',
  },
  {
    studentName: 'Bilal Ahmed',
    rollNumber: 'SP24-BSE-008',
    email: 'bilal.ahmed@example.com',
    department: 'Software Engineering',
    semester: 2,
    section: 'A',
    contactNumber: '0302-7890123',
    address: 'Flat 9A, Askari Tower, Rawalpindi',
  },
  {
    studentName: 'Hira Shahid',
    rollNumber: 'FA23-BIT-011',
    email: 'hira.shahid@example.com',
    department: 'Information Technology',
    semester: 4,
    section: 'B',
    contactNumber: '0334-8901234',
    address: 'House 18, University Town, Peshawar',
  },
  {
    studentName: 'Usman Ghani',
    rollNumber: 'SP22-BBA-030',
    email: 'usman.ghani@example.com',
    department: 'Business Administration',
    semester: 6,
    section: 'A',
    contactNumber: '0346-9012345',
    address: 'Office 4, Blue Area, Islamabad',
  },
  {
    studentName: 'Maryam Javed',
    rollNumber: 'FA24-BME-005',
    email: 'maryam.javed@example.com',
    department: 'Mechanical Engineering',
    semester: 2,
    section: 'C',
    contactNumber: '0322-0123456',
    address: 'House 27, Gulshan-e-Iqbal, Karachi',
  },
];

const seedStudents = async () => {
  await connectDB(process.env.MONGODB_URI);

  // Upsert by roll number so running the script twice does not create duplicates.
  const operations = sampleStudents.map((student) => ({
    updateOne: {
      filter: { rollNumber: student.rollNumber.toUpperCase() },
      update: { $setOnInsert: student },
      upsert: true,
    },
  }));

  const result = await Student.bulkWrite(operations);

  console.log(
    `Seed complete: ${result.upsertedCount} student(s) added, ${result.matchedCount} already existed.`
  );
  console.log(`Total students in database: ${await Student.countDocuments()}`);
};

seedStudents()
  .catch((error) => {
    console.error('Seeding failed:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDB();
  });
