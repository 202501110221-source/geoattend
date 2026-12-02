import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../db.js';
import { requireAuth, sanitizeUser, signToken } from '../utils/auth.js';

const router = Router();

router.post('/register', (req, res) => {
  const { name, email, password, role = 'student', studentId, department } = req.body || {};

  if (!name?.trim() || !email?.trim() || !password) {
    return res.status(400).json({ error: 'Name, email, and password are required' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }
  if (!['lecturer', 'student'].includes(role)) {
    return res.status(400).json({ error: 'Role must be either lecturer or student' });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists' });
  }

  const passwordHash = bcrypt.hashSync(password, 10);
  const autoStudentId =
    role === 'student'
      ? studentId?.trim() || `STU-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`
      : null;

  const result = db
    .prepare(
      `INSERT INTO users (name, email, password_hash, role, student_id, department)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      name.trim(),
      normalizedEmail,
      passwordHash,
      role,
      autoStudentId,
      department?.trim() || 'Computer Science'
    );

  const created = db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid);
  const user = sanitizeUser(created);
  const token = signToken(created);

  return res.status(201).json({ token, user });
});

router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email?.trim() || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(normalizedEmail);
  if (!userRow || !bcrypt.compareSync(password, userRow.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  const user = sanitizeUser(userRow);
  const token = signToken(userRow);
  return res.json({ token, user });
});

router.get('/me', requireAuth, (req, res) => {
  return res.json({ user: req.user });
});

export default router;
