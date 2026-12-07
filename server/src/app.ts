import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { CLIENT_ORIGIN, IS_DEMO, PORT, ROOT_DIR } from './config';
import { one } from './db';
import { requireAuth } from './auth';
import { errorHandler } from './http';
import { authRouter } from './routes/auth.routes';
import { shopRouter } from './routes/shop.routes';
import { orderRouter } from './routes/order.routes';
import { printRouter } from './routes/print.routes';
import { studentRouter } from './routes/student.routes';
import { merchantRouter } from './routes/merchant.routes';
import { adminRouter } from './routes/admin.routes';
import { groupRouter } from './routes/group.routes';
import { notificationRouter } from './routes/notification.routes';
import { subscribe } from './events';
import { getUserFromToken } from './auth';

export const app = express();

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || origin === CLIENT_ORIGIN || origin.startsWith('http://localhost') || origin.startsWith('http://127.0.0.1')) {
        return callback(null, true);
      }
      return callback(new Error('Not allowed by CORS'));
    },
  }),
);
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'Campus Flow API',
    mode: IS_DEMO ? 'local-demo' : 'cloud',
    database: 'sqlite-local',
    time: new Date().toISOString(),
  });
});

// Server-Sent Events for synchronised order/notification updates. EventSource cannot
// send headers, so the short-lived JWT is passed as a query parameter and verified here.
app.get('/api/events', (req, res) => {
  const token = typeof req.query.token === 'string' ? req.query.token : undefined;
  const user = getUserFromToken(token);
  if (!user) return res.status(401).json({ error: 'Authentication required' });
  const profile = one<{ status: string }>('SELECT status FROM profiles WHERE id = ?', user.id);
  if (!profile || profile.status !== 'active') return res.status(401).json({ error: 'Account is not active' });

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write(`event: connected\ndata: ${JSON.stringify({ type: 'connected', at: new Date().toISOString() })}\n\n`);
  subscribe(user.id, res);
});

app.use('/api/auth', authRouter);
app.use('/api/shops', shopRouter);
app.use('/api/orders', orderRouter);
app.use('/api/print', printRouter);
app.use('/api/student', studentRouter);
app.use('/api/groups', groupRouter);
app.use('/api/merchant', merchantRouter);
app.use('/api/admin', adminRouter);
app.use('/api/notifications', notificationRouter);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// In production the built SPA is served by Express. Uploaded documents are never static.
const clientDist = path.resolve(ROOT_DIR, '../client/dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

app.use(errorHandler);

export { requireAuth };
export const APP_PORT = PORT;
