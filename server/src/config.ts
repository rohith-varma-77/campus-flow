import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';

export const PORT = Number(process.env.PORT || 4000);
export const JWT_SECRET = process.env.JWT_SECRET || 'campus-flow-local-demo-secret-change-me';
export const ROOT_DIR = path.resolve(__dirname, '..');
export const DATA_DIR = process.env.DATA_DIR || path.join(ROOT_DIR, 'data');
export const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(ROOT_DIR, 'uploads');
export const PRIVATE_UPLOAD_DIR = path.join(UPLOAD_DIR, 'private');
export const TEMP_UPLOAD_DIR = path.join(UPLOAD_DIR, 'tmp');
export const DB_FILE = process.env.DATABASE_FILE || path.join(DATA_DIR, 'campusflow.db');
export const IS_DEMO = !process.env.SUPABASE_URL;
export const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
export const DOCUMENT_RETENTION_DAYS = Number(process.env.DOCUMENT_RETENTION_DAYS || 30);

for (const dir of [DATA_DIR, UPLOAD_DIR, PRIVATE_UPLOAD_DIR, TEMP_UPLOAD_DIR]) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}
