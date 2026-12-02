import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import bcrypt from 'bcryptjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '..');

const configuredPath = process.env.DB_PATH || './data/geoattend.sqlite';
const dbPath = path.isAbsolute(configuredPath)
  ? configuredPath
  : path.resolve(serverRoot, configuredPath);

fs.mkdirSync(path.dirname(dbPath), { recursive: true });

export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('lecturer', 'student')),
    student_id TEXT,
    department TEXT DEFAULT 'Computer Science',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS courses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    department TEXT NOT NULL DEFAULT 'Computer Science',
    room TEXT NOT NULL,
    schedule TEXT NOT NULL,
    lecturer_id INTEGER NOT NULL,
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    geofence_radius INTEGER NOT NULL DEFAULT 100,
    expected_students INTEGER NOT NULL DEFAULT 30,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (lecturer_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    course_id INTEGER NOT NULL,
    lecturer_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    short_code TEXT NOT NULL UNIQUE,
    secret TEXT NOT NULL,
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    geofence_radius INTEGER NOT NULL DEFAULT 100,
    allow_manual_code INTEGER NOT NULL DEFAULT 1,
    allow_demo_gps INTEGER NOT NULL DEFAULT 1,
    is_active INTEGER NOT NULL DEFAULT 1,
    started_at TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL,
    ended_at TEXT,
    FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
    FOREIGN KEY (lecturer_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS attendance (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL,
    course_id INTEGER NOT NULL,
    student_id INTEGER NOT NULL,
    checked_in_at TEXT NOT NULL DEFAULT (datetime('now')),
    latitude REAL,
    longitude REAL,
    distance_meters REAL DEFAULT 0,
    accuracy_meters REAL DEFAULT 0,
    method TEXT NOT NULL CHECK(method IN ('qr', 'code', 'manual')),
    is_demo_gps INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'present' CHECK(status IN ('present', 'late')),
    UNIQUE(session_id, student_id),
    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
    FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_courses_lecturer ON courses(lecturer_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_course ON sessions(course_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_active ON sessions(is_active);
  CREATE INDEX IF NOT EXISTS idx_attendance_session ON attendance(session_id);
  CREATE INDEX IF NOT EXISTS idx_attendance_student ON attendance(student_id);
`);

function seedDemoData() {
  const count = db.prepare('SELECT COUNT(*) as total FROM users').get();
  if (count.total > 0) return;

  const passwordHash = bcrypt.hashSync('demo1234', 10);

  const insertUser = db.prepare(`
    INSERT INTO users (name, email, password_hash, role, student_id, department)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const lecturerRes = insertUser.run(
    'Dr. Elena Vance',
    'lecturer@geoattend.edu',
    passwordHash,
    'lecturer',
    null,
    'Computer Science'
  );
  const lecturerId = Number(lecturerRes.lastInsertRowid);

  const demoStudents = [
    ['Alex Rivera', 'student@geoattend.edu', 'STU-2026-001', 'Computer Science'],
    ['Priya Sharma', 'priya@geoattend.edu', 'STU-2026-002', 'Computer Science'],
    ['Marcus Chen', 'marcus@geoattend.edu', 'STU-2026-003', 'Data Science'],
    ['Sara Patel', 'sara@geoattend.edu', 'STU-2026-004', 'Computer Science'],
    ['Daniel Okafor', 'daniel@geoattend.edu', 'STU-2026-005', 'Software Engineering'],
  ];

  const studentIds = demoStudents.map(([name, email, sid, dept]) => {
    const r = insertUser.run(name, email, passwordHash, 'student', sid, dept);
    return Number(r.lastInsertRowid);
  });

  const insertCourse = db.prepare(`
    INSERT INTO courses (code, name, department, room, schedule, lecturer_id, latitude, longitude, geofence_radius, expected_students)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const c1 = Number(
    insertCourse.run(
      'CS301',
      'Software Engineering & Architecture',
      'Computer Science',
      'Innovation Hall 204',
      'Mon & Wed • 09:00 AM - 10:30 AM',
      lecturerId,
      18.5204,
      73.8567,
      100,
      5
    ).lastInsertRowid
  );

  const c2 = Number(
    insertCourse.run(
      'CS405',
      'Cloud & Distributed Systems',
      'Computer Science',
      'Tech Center Lab B',
      'Tue & Thu • 11:00 AM - 12:30 PM',
      lecturerId,
      18.5211,
      73.8575,
      120,
      5
    ).lastInsertRowid
  );

  const c3 = Number(
    insertCourse.run(
      'DS210',
      'Applied Machine Learning',
      'Data Science',
      'Auditorium East 102',
      'Fri • 02:00 PM - 04:00 PM',
      lecturerId,
      18.5198,
      73.8561,
      150,
      5
    ).lastInsertRowid
  );

  const insertSession = db.prepare(`
    INSERT INTO sessions (id, course_id, lecturer_id, title, short_code, secret, latitude, longitude, geofence_radius, allow_manual_code, allow_demo_gps, is_active, started_at, expires_at, ended_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 0, ?, ?, ?)
  `);

  const insertAttendance = db.prepare(`
    INSERT INTO attendance (session_id, course_id, student_id, checked_in_at, latitude, longitude, distance_meters, accuracy_meters, method, is_demo_gps, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `);

  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;

  const historicalSessions = [
    {
      courseId: c1,
      title: 'Week 1: Agile & System Design',
      shortCode: 'CS301A',
      daysAgo: 6,
      lat: 18.5204,
      lng: 73.8567,
      attendees: [0, 1, 2, 3, 4],
    },
    {
      courseId: c2,
      title: 'Week 2: Consensus & Raft Protocol',
      shortCode: 'CS405B',
      daysAgo: 4,
      lat: 18.5211,
      lng: 73.8575,
      attendees: [0, 1, 2, 4],
    },
    {
      courseId: c1,
      title: 'Week 2: Microservices & API Gateways',
      shortCode: 'CS301C',
      daysAgo: 2,
      lat: 18.5204,
      lng: 73.8567,
      attendees: [0, 1, 3, 4],
    },
    {
      courseId: c3,
      title: 'Week 3: Neural Networks Workshop',
      shortCode: 'DS210D',
      daysAgo: 1,
      lat: 18.5198,
      lng: 73.8561,
      attendees: [0, 2, 3],
    },
  ];

  for (const s of historicalSessions) {
    const sid = crypto.randomUUID();
    const start = new Date(now - s.daysAgo * dayMs);
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    insertSession.run(
      sid,
      s.courseId,
      lecturerId,
      s.title,
      s.shortCode,
      crypto.randomBytes(16).toString('hex'),
      s.lat,
      s.lng,
      100,
      start.toISOString(),
      end.toISOString(),
      end.toISOString()
    );

    s.attendees.forEach((idx, order) => {
      const checkTime = new Date(start.getTime() + (order * 3 + 2) * 60 * 1000);
      const distance = Math.round((8 + order * 11.4) * 10) / 10;
      insertAttendance.run(
        sid,
        s.courseId,
        studentIds[idx],
        checkTime.toISOString(),
        s.lat + 0.0001 * (order + 1),
        s.lng - 0.00008 * (order + 1),
        distance,
        12,
        order % 4 === 3 ? 'code' : 'qr',
        order === 4 ? 'late' : 'present'
      );
    });
  }

  console.log('[GeoAttend] Seeded demo lecturer, students, courses, and sample attendance records.');
}

seedDemoData();
