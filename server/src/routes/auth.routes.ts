import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { all, one, run, uuid, nowIso } from '../db';
import { signToken, requireAuth, type AuthUser } from '../auth';
import { ApiError } from '../errors';
import { asyncHandler } from '../http';

export const authRouter = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name').max(80),
  email: z.string().trim().email('Enter a valid email address').max(160),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
  collegeId: z.string().min(1, 'Select your college'),
});

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
});

interface ProfileRow {
  id: string;
  role: 'student' | 'merchant' | 'admin';
  name: string;
  email: string;
  password_hash: string;
  college_id: string | null;
  phone: string | null;
  status: string;
  created_at: string;
}

function publicUser(row: ProfileRow) {
  const college = row.college_id
    ? one<{ id: string; name: string; short_name: string }>(
        'SELECT id, name, short_name FROM colleges WHERE id = ?',
        row.college_id,
      )
    : null;
  const shop =
    row.role === 'merchant'
      ? one<{ id: string; name: string; slug: string; type: string; icon: string }>(
          `SELECT s.id, s.name, s.slug, s.type, s.icon FROM shops s
           JOIN shop_members sm ON sm.shop_id = s.id WHERE sm.profile_id = ? LIMIT 1`,
          row.id,
        )
      : null;
  return {
    id: row.id,
    role: row.role,
    name: row.name,
    email: row.email,
    phone: row.phone,
    status: row.status,
    collegeId: row.college_id,
    college: college ? { id: college.id, name: college.name, shortName: college.short_name } : null,
    shop: shop ?? null,
  };
}

authRouter.get(
  '/colleges',
  asyncHandler((_req, res) => {
    const colleges = all<{ id: string; name: string; short_name: string; city: string | null }>(
      'SELECT id, name, short_name, city FROM colleges ORDER BY name',
    );
    res.json({ colleges: colleges.map((c) => ({ id: c.id, name: c.name, shortName: c.short_name, city: c.city })) });
  }),
);

authRouter.post(
  '/register',
  asyncHandler((req, res) => {
    const input = registerSchema.parse(req.body);
    const college = one<{ id: string }>('SELECT id FROM colleges WHERE id = ?', input.collegeId);
    if (!college) throw new ApiError(400, 'Select a valid college.');
    const existing = one<{ id: string }>('SELECT id FROM profiles WHERE email = ?', input.email);
    if (existing) throw new ApiError(409, 'An account with this email already exists.');

    const id = uuid();
    const timestamp = nowIso();
    run(
      `INSERT INTO profiles (id, role, name, email, password_hash, college_id, phone, status, created_at, updated_at)
       VALUES (?, 'student', ?, ?, ?, ?, NULL, 'active', ?, ?)`,
      id,
      input.name,
      input.email,
      bcrypt.hashSync(input.password, 10),
      input.collegeId,
      timestamp,
      timestamp,
    );
    const row = one<ProfileRow>('SELECT * FROM profiles WHERE id = ?', id)!;
    const user: AuthUser = { id, role: 'student', collegeId: input.collegeId, name: input.name, email: input.email };
    res.status(201).json({ token: signToken(user), user: publicUser(row) });
  }),
);

authRouter.post(
  '/login',
  asyncHandler((req, res) => {
    const input = loginSchema.parse(req.body);
    const row = one<ProfileRow>('SELECT * FROM profiles WHERE email = ?', input.email);
    if (!row || !bcrypt.compareSync(input.password, row.password_hash)) {
      throw new ApiError(401, 'Incorrect email or password.');
    }
    if (row.status !== 'active') throw new ApiError(403, 'This account has been suspended. Contact your campus admin.');
    const user: AuthUser = {
      id: row.id,
      role: row.role,
      collegeId: row.college_id,
      name: row.name,
      email: row.email,
    };
    res.json({ token: signToken(user), user: publicUser(row) });
  }),
);

authRouter.get(
  '/me',
  requireAuth,
  asyncHandler((req, res) => {
    const row = one<ProfileRow>('SELECT * FROM profiles WHERE id = ?', req.user!.id);
    if (!row) throw new ApiError(404, 'Profile not found.');
    res.json({ user: publicUser(row) });
  }),
);

authRouter.patch(
  '/me',
  requireAuth,
  asyncHandler((req, res) => {
    const input = z
      .object({
        name: z.string().trim().min(2).max(80).optional(),
        phone: z.string().trim().max(20).nullable().optional(),
      })
      .parse(req.body);
    const row = one<ProfileRow>('SELECT * FROM profiles WHERE id = ?', req.user!.id)!;
    run(
      'UPDATE profiles SET name = ?, phone = ?, updated_at = ? WHERE id = ?',
      input.name ?? row.name,
      input.phone === undefined ? row.phone : input.phone,
      nowIso(),
      req.user!.id,
    );
    res.json({ user: publicUser(one<ProfileRow>('SELECT * FROM profiles WHERE id = ?', req.user!.id)!) });
  }),
);

const scheduleSchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM'),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM'),
  label: z.string().trim().min(1).max(60).default('Class'),
});

authRouter.get(
  '/me/schedule',
  requireAuth,
  asyncHandler((req, res) => {
    const rows = all<Record<string, unknown>>(
      `SELECT id, day_of_week AS dayOfWeek, start_time AS startTime, end_time AS endTime, label
       FROM class_schedules WHERE profile_id = ? ORDER BY day_of_week, start_time`,
      req.user!.id,
    );
    res.json({ schedule: rows });
  }),
);

authRouter.post(
  '/me/schedule',
  requireAuth,
  asyncHandler((req, res) => {
    const input = scheduleSchema.parse(req.body);
    if (input.endTime <= input.startTime) throw new ApiError(400, 'End time must be after start time.');
    const id = uuid();
    run(
      `INSERT INTO class_schedules (id, profile_id, day_of_week, start_time, end_time, label, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      id,
      req.user!.id,
      input.dayOfWeek,
      input.startTime,
      input.endTime,
      input.label,
      nowIso(),
    );
    res.status(201).json({ id });
  }),
);

authRouter.delete(
  '/me/schedule/:id',
  requireAuth,
  asyncHandler((req, res) => {
    const result = run('DELETE FROM class_schedules WHERE id = ? AND profile_id = ?', req.params.id, req.user!.id);
    if (Number(result.changes) !== 1) throw new ApiError(404, 'Class not found.');
    res.status(204).end();
  }),
);
