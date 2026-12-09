import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');

dotenv.config({ path: path.join(ROOT_DIR, '.env') });

const hasSupabase = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY);

export const ENV = {
  PORT: Number(process.env.PORT || 3001),
  JWT_SECRET: process.env.JWT_SECRET || 'is063-trade-lc-dev-secret-change-in-production',
  JWT_EXPIRES_IN: Number(process.env.JWT_EXPIRES_IN || 3600),
  CORS_ORIGIN: process.env.CORS_ORIGIN || 'http://localhost:5173',
  UPLOAD_MAX_BYTES: Number(process.env.UPLOAD_MAX_BYTES || 10 * 1024 * 1024),
  DB_DRIVER: process.env.DB_DRIVER || (hasSupabase ? 'supabase' : 'sqlite'),
  SUPABASE_URL: process.env.SUPABASE_URL || '',
  SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY || '',
  SUPABASE_STORAGE_BUCKET: process.env.SUPABASE_STORAGE_BUCKET || 'lc-documents',
  ROOT_DIR,
  SCHEMA_SQLITE_PATH: path.join(ROOT_DIR, 'database', 'schema.sqlite.sql'),
  DB_FILE: process.env.DB_FILE
    ? path.resolve(ROOT_DIR, process.env.DB_FILE)
    : path.join(ROOT_DIR, 'database', 'is063.sqlite'),
  UPLOADS_DIR: path.join(ROOT_DIR, 'uploads'),
};
