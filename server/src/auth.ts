import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { JWT_SECRET } from './config';
import { one } from './db';

export type Role = 'student' | 'merchant' | 'admin';

export interface AuthUser {
  id: string;
  role: Role;
  collegeId: string | null;
  name: string;
  email: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function signToken(user: AuthUser): string {
  return jwt.sign(user, JWT_SECRET, { expiresIn: '7d' });
}

export function verifyToken(token: string): AuthUser {
  return jwt.verify(token, JWT_SECRET) as AuthUser;
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentication required' });

  try {
    const payload = verifyToken(token);
    const profile = one<{ id: string; role: Role; college_id: string | null; name: string; email: string; status: string }>(
      'SELECT id, role, college_id, name, email, status FROM profiles WHERE id = ?',
      payload.id,
    );
    if (!profile || profile.status !== 'active') {
      return res.status(401).json({ error: 'Account is not active' });
    }
    req.user = {
      id: profile.id,
      role: profile.role,
      collegeId: profile.college_id,
      name: profile.name,
      email: profile.email,
    };
    next();
  } catch {
    return res.status(401).json({ error: 'Session expired. Please sign in again.' });
  }
}

export function requireRole(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'You do not have access to this resource' });
    next();
  };
}

export function getUserFromToken(token: string | undefined): AuthUser | null {
  if (!token) return null;
  try {
    return verifyToken(token);
  } catch {
    return null;
  }
}
