import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth, requireRole } from '../utils/auth.js';
import { calculateDistanceMeters, isValidCoordinates } from '../utils/geo.js';
import { verifyRotatingToken } from '../utils/token.js';

const router = Router();

router.post('/check-in', requireAuth, requireRole('student'), (req, res) => {
  const {
    sessionId,
    token,
    shortCode,
    latitude,
    longitude,
    accuracy = 0,
    isDemoGps = false,
  } = req.body || {};

  let session = null;
  if (sessionId) {
    session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(String(sessionId).trim());
  } else if (shortCode) {
    session = db
      .prepare('SELECT * FROM sessions WHERE short_code = ?')
      .get(String(shortCode).trim().toUpperCase());
  }

  if (!session) {
    return res.status(404).json({ error: 'Attendance session not found' });
  }

  const now = Date.now();
  const expiresMs = new Date(session.expires_at).getTime();
  if (!session.is_active || now > expiresMs) {
    db.prepare('UPDATE sessions SET is_active = 0, ended_at = COALESCE(ended_at, expires_at) WHERE id = ?').run(
      session.id
    );
    return res.status(400).json({ error: 'This attendance session has already ended or expired' });
  }

  // Verify authorization method: rotating QR token OR short code
  let method = null;
  if (token) {
    if (!verifyRotatingToken(session.id, session.secret, token, now)) {
      return res.status(400).json({
        error: 'QR code has expired. Please scan the live QR code displayed by your lecturer.',
      });
    }
    method = 'qr';
  } else if (shortCode) {
    if (!session.allow_manual_code) {
      return res.status(403).json({
        error: 'Manual code entry is disabled for this session. Please scan the QR code.',
      });
    }
    if (String(shortCode).trim().toUpperCase() !== session.short_code) {
      return res.status(400).json({ error: 'Invalid session code' });
    }
    method = 'code';
  } else {
    return res.status(400).json({ error: 'A valid QR token or session code is required' });
  }

  // Validate GPS coordinates
  let lat = Number(latitude);
  let lng = Number(longitude);
  let usedDemoGps = 0;

  if (isDemoGps) {
    if (!session.allow_demo_gps) {
      return res.status(403).json({
        error: 'Simulated GPS is disabled for this session. Please allow real device location.',
      });
    }
    // Slight realistic offset inside the classroom geofence (approx 5–12m)
    lat = session.latitude + 0.00005;
    lng = session.longitude - 0.00004;
    usedDemoGps = 1;
  }

  if (!isValidCoordinates(lat, lng)) {
    return res.status(400).json({
      error: 'Unable to verify your GPS location. Please enable location access and try again.',
    });
  }

  const distanceMeters = calculateDistanceMeters(session.latitude, session.longitude, lat, lng);
  if (distanceMeters > session.geofence_radius) {
    return res.status(403).json({
      error: `You are ${distanceMeters}m away from the classroom (allowed radius: ${session.geofence_radius}m).`,
      code: 'OUT_OF_GEOFENCE',
      distanceMeters,
      geofenceRadius: session.geofence_radius,
    });
  }

  const existing = db
    .prepare('SELECT id, checked_in_at FROM attendance WHERE session_id = ? AND student_id = ?')
    .get(session.id, req.user.id);
  if (existing) {
    return res.status(409).json({
      error: 'You have already checked in to this session',
      checkedInAt: existing.checked_in_at,
    });
  }

  const startedMs = new Date(session.started_at).getTime();
  const minutesSinceStart = (now - startedMs) / (60 * 1000);
  const status = minutesSinceStart > 15 ? 'late' : 'present';

  const result = db
    .prepare(
      `INSERT INTO attendance (
         session_id, course_id, student_id, checked_in_at,
         latitude, longitude, distance_meters, accuracy_meters,
         method, is_demo_gps, status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      session.id,
      session.course_id,
      req.user.id,
      new Date(now).toISOString(),
      lat,
      lng,
      distanceMeters,
      Math.round(Number(accuracy) || 0),
      method,
      usedDemoGps,
      status
    );

  const course = db.prepare('SELECT code, name, room FROM courses WHERE id = ?').get(session.course_id);

  return res.status(201).json({
    ok: true,
    record: {
      id: Number(result.lastInsertRowid),
      sessionId: session.id,
      sessionTitle: session.title,
      courseCode: course.code,
      courseName: course.name,
      room: course.room,
      distanceMeters,
      geofenceRadius: session.geofence_radius,
      method,
      isDemoGps: Boolean(usedDemoGps),
      status,
      checkedInAt: new Date(now).toISOString(),
    },
  });
});

router.get('/my', requireAuth, requireRole('student'), (req, res) => {
  const records = db
    .prepare(
      `SELECT a.id, a.checked_in_at, a.distance_meters, a.method, a.is_demo_gps, a.status,
              s.id AS session_id, s.title AS session_title, s.started_at,
              c.id AS course_id, c.code AS course_code, c.name AS course_name, c.room
       FROM attendance a
       JOIN sessions s ON s.id = a.session_id
       JOIN courses c ON c.id = a.course_id
       WHERE a.student_id = ?
       ORDER BY a.checked_in_at DESC`
    )
    .all(req.user.id);

  const courseSummary = db
    .prepare(
      `SELECT c.id, c.code, c.name, c.room, c.schedule,
              (SELECT COUNT(*) FROM sessions s WHERE s.course_id = c.id) AS total_sessions,
              (SELECT COUNT(*) FROM attendance a WHERE a.course_id = c.id AND a.student_id = ?) AS attended_sessions
       FROM courses c
       ORDER BY c.code ASC`
    )
    .all(req.user.id);

  const totalSessionsAcrossCourses = courseSummary.reduce((sum, c) => sum + c.total_sessions, 0);
  const totalAttended = records.length;
  const overallRate =
    totalSessionsAcrossCourses > 0
      ? Math.min(100, Math.round((totalAttended / totalSessionsAcrossCourses) * 100))
      : 0;

  return res.json({
    stats: {
      totalAttended,
      totalSessions: totalSessionsAcrossCourses,
      overallRate,
      onTimeCount: records.filter((r) => r.status === 'present').length,
    },
    courseSummary,
    records,
  });
});

router.get('/records', requireAuth, requireRole('lecturer'), (req, res) => {
  const { courseId, sessionId, search } = req.query;
  const conditions = ['c.lecturer_id = ?'];
  const params = [req.user.id];

  if (courseId) {
    conditions.push('a.course_id = ?');
    params.push(Number(courseId));
  }
  if (sessionId) {
    conditions.push('a.session_id = ?');
    params.push(String(sessionId));
  }
  if (search?.trim()) {
    const q = `%${search.trim().toLowerCase()}%`;
    conditions.push('(LOWER(u.name) LIKE ? OR LOWER(u.email) LIKE ? OR LOWER(COALESCE(u.student_id, \'\')) LIKE ?)');
    params.push(q, q, q);
  }

  const records = db
    .prepare(
      `SELECT a.id, a.checked_in_at, a.distance_meters, a.accuracy_meters, a.method, a.is_demo_gps, a.status,
              s.id AS session_id, s.title AS session_title, s.started_at, s.geofence_radius,
              c.id AS course_id, c.code AS course_code, c.name AS course_name,
              u.name AS student_name, u.email AS student_email, u.student_id AS student_code
       FROM attendance a
       JOIN sessions s ON s.id = a.session_id
       JOIN courses c ON c.id = a.course_id
       JOIN users u ON u.id = a.student_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY a.checked_in_at DESC
       LIMIT 300`
    )
    .all(...params);

  return res.json({ records });
});

router.get('/analytics', requireAuth, requireRole('lecturer'), (req, res) => {
  db.prepare(
    `UPDATE sessions SET is_active = 0, ended_at = COALESCE(ended_at, expires_at)
     WHERE is_active = 1 AND datetime(expires_at) <= datetime('now')`
  ).run();

  const kpis = db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM courses WHERE lecturer_id = ?) AS total_courses,
         (SELECT COUNT(*) FROM sessions WHERE lecturer_id = ?) AS total_sessions,
         (SELECT COUNT(*) FROM sessions WHERE lecturer_id = ? AND is_active = 1) AS active_sessions,
         (SELECT COUNT(*) FROM attendance a JOIN courses c ON c.id = a.course_id WHERE c.lecturer_id = ?) AS total_checkins,
         (SELECT COUNT(DISTINCT a.student_id) FROM attendance a JOIN courses c ON c.id = a.course_id WHERE c.lecturer_id = ?) AS unique_students`
    )
    .get(req.user.id, req.user.id, req.user.id, req.user.id, req.user.id);

  const sessionTrends = db
    .prepare(
      `SELECT s.id, s.title, s.started_at, c.code AS course_code, c.expected_students,
              (SELECT COUNT(*) FROM attendance a WHERE a.session_id = s.id) AS attendees
       FROM sessions s
       JOIN courses c ON c.id = s.course_id
       WHERE s.lecturer_id = ?
       ORDER BY s.started_at DESC
       LIMIT 8`
    )
    .all(req.user.id)
    .reverse()
    .map((row) => ({
      ...row,
      rate:
        row.expected_students > 0
          ? Math.min(100, Math.round((row.attendees / row.expected_students) * 100))
          : 0,
    }));

  const avgRate =
    sessionTrends.length > 0
      ? Math.round(sessionTrends.reduce((sum, s) => sum + s.rate, 0) / sessionTrends.length)
      : 0;

  const recentCheckins = db
    .prepare(
      `SELECT a.id, a.checked_in_at, a.distance_meters, a.method, a.status,
              c.code AS course_code, s.title AS session_title,
              u.name AS student_name, u.student_id AS student_code
       FROM attendance a
       JOIN sessions s ON s.id = a.session_id
       JOIN courses c ON c.id = a.course_id
       JOIN users u ON u.id = a.student_id
       WHERE c.lecturer_id = ?
       ORDER BY a.checked_in_at DESC
       LIMIT 8`
    )
    .all(req.user.id);

  return res.json({
    kpis: { ...kpis, avg_attendance_rate: avgRate },
    sessionTrends,
    recentCheckins,
  });
});

function escapeCsvCell(value) {
  const str = String(value ?? '');
  const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

router.get('/export', requireAuth, requireRole('lecturer'), (req, res) => {
  const { courseId, sessionId } = req.query;
  const conditions = ['c.lecturer_id = ?'];
  const params = [req.user.id];

  if (courseId) {
    conditions.push('a.course_id = ?');
    params.push(Number(courseId));
  }
  if (sessionId) {
    conditions.push('a.session_id = ?');
    params.push(String(sessionId));
  }

  const rows = db
    .prepare(
      `SELECT c.code AS course_code, c.name AS course_name, s.title AS session_title,
              u.student_id AS student_code, u.name AS student_name, u.email AS student_email,
              a.status, a.method, a.distance_meters, a.is_demo_gps, a.checked_in_at
       FROM attendance a
       JOIN sessions s ON s.id = a.session_id
       JOIN courses c ON c.id = a.course_id
       JOIN users u ON u.id = a.student_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY a.checked_in_at DESC`
    )
    .all(...params);

  const headers = [
    'Course Code',
    'Course Name',
    'Session',
    'Student ID',
    'Student Name',
    'Student Email',
    'Status',
    'Method',
    'Distance (m)',
    'GPS Mode',
    'Checked In At (UTC)',
  ];

  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) =>
      [
        r.course_code,
        r.course_name,
        r.session_title,
        r.student_code || '-',
        r.student_name,
        r.student_email,
        r.status,
        r.method.toUpperCase(),
        r.distance_meters,
        r.is_demo_gps ? 'Demo GPS' : 'Verified GPS',
        r.checked_in_at,
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];

  const filename = `geoattend-report-${new Date().toISOString().slice(0, 10)}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.send(lines.join('\r\n'));
});

export default router;
