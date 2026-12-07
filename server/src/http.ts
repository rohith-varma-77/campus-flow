import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ZodError } from 'zod';
import { ApiError } from './errors';

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown> | unknown,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function errorHandler(error: unknown, req: Request, res: Response, _next: NextFunction) {
  if (error instanceof ZodError) {
    const first = error.errors[0];
    return res.status(400).json({
      error: first?.message ? `${first.path.join('.')}: ${first.message}` : 'Invalid request data.',
      details: error.flatten(),
    });
  }
  if (error instanceof ApiError) {
    return res.status(error.status).json({
      error: error.message,
      code: error.code,
      ...(error.details ?? {}),
    });
  }
  const maybe = error as { code?: string; message?: string; status?: number };
  if (maybe?.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'The uploaded file is too large.' });
  }
  if (maybe?.code === 'SQLITE_CONSTRAINT_UNIQUE' || (maybe?.message ?? '').includes('UNIQUE constraint failed')) {
    return res.status(409).json({ error: 'That action conflicts with an existing record.' });
  }
  console.error('[api error]', req.method, req.originalUrl, error);
  return res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
}
