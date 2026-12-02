import crypto from 'node:crypto';
import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth, requireRole } from '../utils/auth.js';
import { isValidCoordinates } from '../utils/geo.js';
import { generateShortCode, getCurrentRotatingToken } from '../utils/token.js';

const router = Router();

function expireStaleSessions() {
  db.prepare(
    `UPDATE sessions
     SET is_active = 0, ended_at = COALESCE(ended_at, expires_at)
     WHERE is_active = 1 AND datetime(expires_at) <= datetime('now')`
  ).run();
}

router.get('/', requireAuth, (req, res) => {
  expireStaleSessions();

  if (req.user.role === 'lecturer') {
    const sessions = db
      .prepare(
        `SELECT s.id, s.course_id, s.title, s.short_code, s.latitude, s.longitude,
                s.geofence_radius, s.allow_manual_code, s.allow_demo_gps,
                s.is_active, s.started_at, s.expires_at, s.ended_at,
                c.code AS course_code, c.name AS course_name, c.room, c.expected_students,
                (SELECT COUNT(*) FROM attendance a WHERE a.session_id = s.id) AS attendee_count
         FROM sessions s
         JOIN courses c ON c.id = s.course_id
         WHERE s.lecturer_id = ?
         ORDER BY s.started_at DESC
         LIMIT 50`
      )
      .all(req.user.id);
    return res.json({ sessions });
  }

  const sessions = db
    .prepare(
      `SELECT s.id, s.course_id, s.title, s.short_code, s.latitude, s.longitude,
              s.geofence_radius, s.allow_manual_code, s.allow_demo_gps,
              s.is_active, s.started_at, s.expires_at,
              c.code AS course_code, c.name AS course_name, c.room,
              u.name AS lecturer_name,
              EXISTS(SELECT 1 FROM attendance a WHERE a.session_id = s.id AND a.student_id = ?) AS already_checked_in
       FROM sessions s
       JOIN courses c ON c.id = s.course_id
       JOIN users u ON u.id = s.lecturer_id
       WHERE s.is_active = 1
       ORDER BY s.started_at DESC`
    )
    .all(req.user.id);
  return res.json({ sessions });
});

router.post('/', requireAuth, requireRole('lecturer'), (req, res) => {
  const {
    courseId,
    title,
    durationMinutes = 30,
    latitude,
    longitude,
    geofenceRadius,
    allowManualCode = true,
    allowDemoGps = true,
  } = req.body || {};

  const course = db
    .prepare('SELECT * FROM courses WHERE id = ? AND lecturer_id = ?')
    .get(Number(courseId), req.user.id);

  if (!course) {
    return res.status(404).json({ error: 'Selected course not found' });
  }

  const lat = latitude !== undefined ? Number(latitude) : course.latitude;
  const lng = longitude !== undefined ? Number(longitude) : course.longitude;
  if (!isValidCoordinates(lat, lng)) {
    return res.status(400).json({ error: 'Valid session GPS coordinates are required' });
  }

  const duration = Math.min(240, Math.max(2, Math.round(Number(durationMinutes) || 30)));
  const radius = Math.min(
    2000,
    Math.max(15, Math.round(Number(geofenceRadius ?? course.geofence_radius) || 100))
  );

  const sessionId = crypto.randomUUID();
  const secret = crypto.randomBytes(24).toString('hex');

  let shortCode = generateShortCode(6);
  for (let i = 0; i < 5; i++) {
    const clash = db.prepare('SELECT id FROM sessions WHERE short_code = ?').get(shortCode);
    if (!clash) break;
    shortCode = generateShortCode(6);
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + duration * 60 * 1000);
  const sessionTitle =
    title?.trim() || `${course.code} Attendance • ${now.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;

  db.prepare(
    `INSERT INTO sessions (
       id, course_id, lecturer_id, title, short_code, secret,
       latitude, longitude, geofence_radius, allow_manual_code, allow_demo_gps,
       is_active, started_at, expires_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  ).run(
    sessionId,
    course.id,
    req.user.id,
    sessionTitle,
    shortCode,
    secret,
    lat,
    lng,
    radius,
    allowManualCode ? 1 : 0,
    allowDemoGps ? 1 : 0,
    now.toISOString(),
    expiresAt.toISOString()
  );

  const rotating = getCurrentRotatingToken(sessionId, secret);
  const created = db
    .prepare(
      `SELECT s.id, s.course_id, s.title, s.short_code, s.latitude, s.longitude,
              s.geofence_radius, s.allow_manual_code, s.allow_demo_gps,
              s.is_active, s.started_at, s.expires_at,
              c.code AS course_code, c.name AS course_name, c.room, c.expected_students
       FROM sessions s
       JOIN courses c ON c.id = s.course_id
       WHERE s.id = ?`
    )
    .get(sessionId);

  return res.status(201).json({ session: created, qr: rotating });
});

router.get('/lookup/:code', requireAuth, (req, res) => {
  expireStaleSessions();
  const code = String(req.params.code || '').trim().toUpperCase();
  const session = db
    .prepare(
      `SELECT s.id, s.course_id, s.title, s.short_code, s.latitude, s.longitude,
              s.geofence_radius, s.allow_manual_code, s.allow_demo_gps,
              s.is_active, s.started_at, s.expires_at,
              c.code AS course_code, c.name AS course_name, c.room,
              u.name AS lecturer_name
       FROM sessions s
       JOIN courses c ON c.id = s.course_id
       JOIN users u ON u.id = s.lecturer_id
       WHERE s.short_code = ?`
    )
    .get(code);

  if (!session) {
    return res.status(404).json({ error: 'No attendance session found with that code' });
  }

  return res.json({ session });
});

router.get('/:id', requireAuth, (req, res) => {
  expireStaleSessions();
  const sessionRow = db
    .prepare(
      `SELECT s.*, c.code AS course_code, c.name AS course_name, c.room, c.expected_students,
              u.name AS lecturer_name
       FROM sessions s
       JOIN courses c ON c.id = s.course_id
       JOIN users u ON u.id = s.lecturer_id
       WHERE s.id = ?`
    )
    .get(req.params.id);

  if (!sessionRow) {
    return res.status(404).json({ error: 'Session not found' });
  }

  const { secret, ...safeSession } = sessionRow;

  if (req.user.role === 'lecturer' && sessionRow.lecturer_id === req.user.id) {
    const attendees = db
      .prepare(
        `SELECT a.id, a.checked_in_at, a.distance_meters, a.accuracy_meters, a.method, a.is_demo_gps, a.status,
                u.id AS student_user_id, u.name AS student_name, u.email AS student_email, u.student_id AS student_code
         FROM attendance a
         JOIN users u ON u.id = a.student_id
         WHERE a.session_id = ?
         ORDER BY a.checked_in_at DESC`
      )
      .all(sessionRow.id);

    const qr = sessionRow.is_active
      ? getCurrentRotatingToken(sessionRow.id, secret)
      : null;

    return res.json({ session: safeSession, qr, attendees });
  }

  const alreadyCheckedIn = db
    .prepare('SELECT id, checked_in_at, distance_meters, status FROM attendance WHERE session_id = ? AND student_id = ?')
    .get(sessionRow.id, req.user.id);

  return res.json({
    session: safeSession,
    alreadyCheckedIn: alreadyCheckedIn || null,
  });
});

router.post('/:id/end', requireAuth, requireRole('lecturer'), (req, res) => {
  const existing = db
    .prepare('SELECT id FROM sessions WHERE id = ? AND lecturer_id = ?')
    .get(req.params.id, req.user.id);

  if (!existing) {
    return res.status(404).json({ error: 'Session not found' });
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE sessions SET is_active = 0, ended_at = ? WHERE id = ?').run(now, existing.id);
  return res.json({ ok: true, endedAt: now });
});

router.post('/:id/manual-checkin', requireAuth, requireRole('lecturer'), (req, res) => {
  const { identifier } = req.body || {};
  if (!identifier?.trim()) {
    return res.status(400).json({ error: 'Student email or Student ID is required' });
  }

  const session = db
    .prepare('SELECT * FROM sessions WHERE id = ? AND lecturer_id = ?')
    .get(req.params.id, req.user.id);
  if (!session) {
    return res.status(404).json({ error: 'Session not found' });
  }

  const query = identifier.trim();
  const student = db
    .prepare(
      `SELECT * FROM users
       WHERE role = 'student' AND (LOWER(email) = LOWER(?) OR LOWER(student_id) = LOWER(?))`
    )
    .get(query, query);

  if (!student) {
    return res.status(404).json({ error: 'No registered student found with that email or Student ID' });
  }

  const existing = db
    .prepare('SELECT id FROM attendance WHERE session_id = ? AND student_id = ?')
    .get(session.id, student.id);
  if (existing) {
    return res.status(409).json({ error: `${student.name} is already marked present for this session` });
  }

  db.prepare(
    `INSERT INTO attendance (session_id, course_id, student_id, latitude, longitude, distance_meters, accuracy_meters, method, is_demo_gps, status)
     VALUES (?, ?, ?, ?, ?, 0, 0, 'manual', 0, 'present')`
  ).run(session.id, session.course_id, student.id, session.latitude, session.longitude);

  return res.status(201).json({ ok: true, studentName: student.name });
});

export default router;
