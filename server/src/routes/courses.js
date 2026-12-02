import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth, requireRole } from '../utils/auth.js';
import { isValidCoordinates } from '../utils/geo.js';

const router = Router();

router.get('/', requireAuth, (req, res) => {
  if (req.user.role === 'lecturer') {
    const courses = db
      .prepare(
        `SELECT c.*,
                (SELECT COUNT(*) FROM sessions s WHERE s.course_id = c.id) AS total_sessions,
                (SELECT COUNT(*) FROM sessions s WHERE s.course_id = c.id AND s.is_active = 1 AND s.expires_at > datetime('now')) AS active_sessions,
                (SELECT COUNT(*) FROM attendance a WHERE a.course_id = c.id) AS total_checkins
         FROM courses c
         WHERE c.lecturer_id = ?
         ORDER BY c.created_at DESC`
      )
      .all(req.user.id);
    return res.json({ courses });
  }

  const courses = db
    .prepare(
      `SELECT c.*, u.name AS lecturer_name,
              (SELECT COUNT(*) FROM sessions s WHERE s.course_id = c.id) AS total_sessions,
              (SELECT COUNT(*) FROM attendance a WHERE a.course_id = c.id AND a.student_id = ?) AS attended_sessions
       FROM courses c
       JOIN users u ON u.id = c.lecturer_id
       ORDER BY c.code ASC`
    )
    .all(req.user.id);
  return res.json({ courses });
});

router.post('/', requireAuth, requireRole('lecturer'), (req, res) => {
  const {
    code,
    name,
    department = 'Computer Science',
    room,
    schedule,
    latitude,
    longitude,
    geofenceRadius = 100,
    expectedStudents = 30,
  } = req.body || {};

  if (!code?.trim() || !name?.trim() || !room?.trim() || !schedule?.trim()) {
    return res.status(400).json({ error: 'Course code, name, room, and schedule are required' });
  }

  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!isValidCoordinates(lat, lng)) {
    return res.status(400).json({ error: 'Valid classroom latitude and longitude are required' });
  }

  const radius = Math.min(2000, Math.max(15, Math.round(Number(geofenceRadius) || 100)));
  const expected = Math.max(1, Math.round(Number(expectedStudents) || 30));

  const result = db
    .prepare(
      `INSERT INTO courses (code, name, department, room, schedule, lecturer_id, latitude, longitude, geofence_radius, expected_students)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      code.trim().toUpperCase(),
      name.trim(),
      department.trim(),
      room.trim(),
      schedule.trim(),
      req.user.id,
      lat,
      lng,
      radius,
      expected
    );

  const course = db.prepare('SELECT * FROM courses WHERE id = ?').get(result.lastInsertRowid);
  return res.status(201).json({ course });
});

router.put('/:id', requireAuth, requireRole('lecturer'), (req, res) => {
  const courseId = Number(req.params.id);
  const existing = db
    .prepare('SELECT * FROM courses WHERE id = ? AND lecturer_id = ?')
    .get(courseId, req.user.id);

  if (!existing) {
    return res.status(404).json({ error: 'Course not found' });
  }

  const {
    code = existing.code,
    name = existing.name,
    department = existing.department,
    room = existing.room,
    schedule = existing.schedule,
    latitude = existing.latitude,
    longitude = existing.longitude,
    geofenceRadius = existing.geofence_radius,
    expectedStudents = existing.expected_students,
  } = req.body || {};

  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!isValidCoordinates(lat, lng)) {
    return res.status(400).json({ error: 'Invalid GPS coordinates' });
  }

  const radius = Math.min(2000, Math.max(15, Math.round(Number(geofenceRadius) || 100)));
  const expected = Math.max(1, Math.round(Number(expectedStudents) || 30));

  db.prepare(
    `UPDATE courses
     SET code = ?, name = ?, department = ?, room = ?, schedule = ?,
         latitude = ?, longitude = ?, geofence_radius = ?, expected_students = ?
     WHERE id = ?`
  ).run(
    String(code).trim().toUpperCase(),
    String(name).trim(),
    String(department).trim(),
    String(room).trim(),
    String(schedule).trim(),
    lat,
    lng,
    radius,
    expected,
    courseId
  );

  const updated = db.prepare('SELECT * FROM courses WHERE id = ?').get(courseId);
  return res.json({ course: updated });
});

router.delete('/:id', requireAuth, requireRole('lecturer'), (req, res) => {
  const courseId = Number(req.params.id);
  const resDel = db
    .prepare('DELETE FROM courses WHERE id = ? AND lecturer_id = ?')
    .run(courseId, req.user.id);

  if (resDel.changes === 0) {
    return res.status(404).json({ error: 'Course not found' });
  }

  return res.json({ ok: true });
});

export default router;
