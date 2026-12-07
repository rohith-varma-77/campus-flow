import type { Response } from 'express';

type Listener = { userId: string; res: Response };

const listeners = new Set<Listener>();

export function subscribe(userId: string, res: Response) {
  const listener = { userId, res };
  listeners.add(listener);
  const heartbeat = setInterval(() => {
    try {
      res.write(`: ping\n\n`);
    } catch {
      clearInterval(heartbeat);
      listeners.delete(listener);
    }
  }, 25000);

  res.on('close', () => {
    clearInterval(heartbeat);
    listeners.delete(listener);
  });
}

export function emitToUsers(userIds: string[], type: string, payload: unknown = {}) {
  const unique = new Set(userIds);
  const data = JSON.stringify({ type, payload, at: new Date().toISOString() });
  for (const listener of listeners) {
    if (!unique.has(listener.userId)) continue;
    try {
      listener.res.write(`event: ${type}\ndata: ${data}\n\n`);
    } catch {
      listeners.delete(listener);
    }
  }
}

export function emitToAdmins(adminIds: string[], type: string, payload: unknown = {}) {
  emitToUsers(adminIds, type, payload);
}
