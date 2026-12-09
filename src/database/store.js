import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { ENV } from '../config/env.js';
import { execute, initDatabase as initSqliteDb, queryAll, queryOne } from './db.js';
import { AppError } from '../utils/response.js';

let supabaseClient = null;

function isSupabaseMode() {
  return ENV.DB_DRIVER === 'supabase';
}

export function getSupabaseClient() {
  if (!supabaseClient) {
    if (!ENV.SUPABASE_URL || !ENV.SUPABASE_SECRET_KEY) {
      throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY are required when DB_DRIVER=supabase.');
    }
    supabaseClient = createClient(ENV.SUPABASE_URL, ENV.SUPABASE_SECRET_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return supabaseClient;
}

export async function initStore({ forceReset = false } = {}) {
  if (!isSupabaseMode()) {
    await initSqliteDb({ forceReset });
    return { driver: 'sqlite' };
  }

  const sb = getSupabaseClient();
  const { error } = await sb.from('TRANGTHAI').select('MaTrangThai').limit(1);
  if (error) {
    if (error.code === 'PGRST205') {
      console.warn(
        '[IS063-BE] CẢNH BÁO: Supabase đã kết nối nhưng chưa có bảng dữ liệu. Hãy chạy file database/supabase_setup.sql trong Supabase SQL Editor.'
      );
    } else {
      console.warn('[IS063-BE] CẢNH BÁO kết nối Supabase:', error.message);
    }
  } else {
    console.log(`[IS063-BE] Đã kết nối Supabase thành công (${ENV.SUPABASE_URL}).`);
  }
  return { driver: 'supabase' };
}

function throwSupabaseError(error, contextMessage = 'Lỗi truy vấn cơ sở dữ liệu.') {
  console.error('[Supabase DB Error]', error);
  if (error.code === '23505') {
    throw new AppError({
      httpStatus: 409,
      code: 'CONFLICT',
      message: 'Dữ liệu bị trùng khóa duy nhất trong cơ sở dữ liệu.',
    });
  }
  if (error.code === '23503') {
    throw new AppError({
      httpStatus: 422,
      code: 'INVALID_REFERENCE',
      message: 'Dữ liệu tham chiếu (khóa ngoại) không hợp lệ.',
    });
  }
  if (error.code === 'PGRST205') {
    throw new AppError({
      httpStatus: 500,
      code: 'SCHEMA_NOT_INITIALIZED',
      message: 'Cơ sở dữ liệu Supabase chưa được khởi tạo bảng. Vui lòng chạy file supabase_setup.sql trên Supabase.',
    });
  }
  throw new AppError({
    httpStatus: 500,
    code: 'INTERNAL_SERVER_ERROR',
    message: contextMessage,
  });
}

function applySqliteFilters(table, filters = {}, orderBy = null) {
  const keys = Object.keys(filters).filter((k) => filters[k] !== undefined);
  const whereParts = [];
  const params = [];
  for (const key of keys) {
    if (filters[key] === null) {
      whereParts.push(`${key} IS NULL`);
    } else if (Array.isArray(filters[key])) {
      if (filters[key].length === 0) return [];
      whereParts.push(`${key} IN (${filters[key].map(() => '?').join(', ')})`);
      params.push(...filters[key]);
    } else {
      whereParts.push(`${key} = ?`);
      params.push(filters[key]);
    }
  }
  const whereClause = whereParts.length ? `WHERE ${whereParts.join(' AND ')}` : '';
  const orderClause = orderBy ? `ORDER BY ${orderBy.column} ${orderBy.ascending === false ? 'DESC' : 'ASC'}` : '';
  return queryAll(`SELECT * FROM ${table} ${whereClause} ${orderClause}`, params);
}

export async function findAll(table, { where = {}, orderBy = null } = {}) {
  if (!isSupabaseMode()) {
    return applySqliteFilters(table, where, orderBy);
  }

  const sb = getSupabaseClient();
  let query = sb.from(table).select('*');
  for (const [col, val] of Object.entries(where)) {
    if (val === undefined) continue;
    if (val === null) {
      query = query.is(col, null);
    } else if (Array.isArray(val)) {
      if (val.length === 0) return [];
      query = query.in(col, val);
    } else {
      query = query.eq(col, val);
    }
  }
  if (orderBy) {
    query = query.order(orderBy.column, { ascending: orderBy.ascending !== false });
  }
  const { data, error } = await query;
  if (error) throwSupabaseError(error);
  return data || [];
}

export async function findOne(table, where = {}, orderBy = null) {
  const rows = await findAll(table, { where, orderBy });
  return rows[0] || null;
}

export async function insertRow(table, row) {
  if (!isSupabaseMode()) {
    const cols = Object.keys(row);
    const placeholders = cols.map(() => '?').join(', ');
    execute(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`, cols.map((c) => row[c] ?? null));
    return row;
  }

  const sb = getSupabaseClient();
  const { data, error } = await sb.from(table).insert(row).select('*').single();
  if (error) throwSupabaseError(error);
  return data;
}

export async function upsertRow(table, row, conflictColumns = []) {
  if (!isSupabaseMode()) {
    const cols = Object.keys(row);
    const placeholders = cols.map(() => '?').join(', ');
    execute(`INSERT OR REPLACE INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`, cols.map((c) => row[c] ?? null));
    return row;
  }

  const sb = getSupabaseClient();
  const { data, error } = await sb
    .from(table)
    .upsert(row, { onConflict: conflictColumns.join(',') })
    .select('*')
    .single();
  if (error) throwSupabaseError(error);
  return data;
}

export async function updateRows(table, where, patch) {
  if (!isSupabaseMode()) {
    const setCols = Object.keys(patch);
    if (!setCols.length) return [];
    const whereCols = Object.keys(where);
    const setClause = setCols.map((c) => `${c} = ?`).join(', ');
    const whereClause = whereCols.map((c) => `${c} = ?`).join(' AND ');
    execute(
      `UPDATE ${table} SET ${setClause} WHERE ${whereClause}`,
      [...setCols.map((c) => patch[c] ?? null), ...whereCols.map((c) => where[c])]
    );
    return applySqliteFilters(table, where);
  }

  const sb = getSupabaseClient();
  let query = sb.from(table).update(patch);
  for (const [col, val] of Object.entries(where)) {
    query = val === null ? query.is(col, null) : query.eq(col, val);
  }
  const { data, error } = await query.select('*');
  if (error) throwSupabaseError(error);
  return data || [];
}

export async function nextSequentialIdAsync(tableName, idColumn, prefix, pad = 3) {
  const rows = await findAll(tableName);
  let maxNum = 0;
  for (const row of rows) {
    const str = String(row[idColumn] || '');
    if (str.startsWith(prefix)) {
      const numPart = parseInt(str.slice(prefix.length).replace(/\D+/g, ''), 10);
      if (Number.isFinite(numPart) && numPart > maxNum) {
        maxNum = numPart;
      }
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(pad, '0')}`;
}

export async function saveUploadedFile({ applicationId, originalName, buffer, mimeType }) {
  const safeName = `${Date.now()}-${path.basename(originalName).replace(/[^a-zA-Z0-9._-]/g, '_')}`;

  if (isSupabaseMode()) {
    const sb = getSupabaseClient();
    const storagePath = `${applicationId}/${safeName}`;
    const { error } = await sb.storage
      .from(ENV.SUPABASE_STORAGE_BUCKET)
      .upload(storagePath, buffer, {
        contentType: mimeType || 'application/octet-stream',
        upsert: false,
      });

    if (!error) {
      return `supabase://${ENV.SUPABASE_STORAGE_BUCKET}/${storagePath}`;
    }
    console.warn('[IS063-BE] Upload Supabase Storage thất bại, fallback lưu đĩa cục bộ:', error.message);
  }

  const appDir = path.join(ENV.UPLOADS_DIR, applicationId);
  fs.mkdirSync(appDir, { recursive: true });
  const fullPath = path.join(appDir, safeName);
  fs.writeFileSync(fullPath, buffer);
  return `/${path.relative(ENV.ROOT_DIR, fullPath).replace(/\\/g, '/')}`;
}

export async function readUploadedFileBuffer(storagePath) {
  const rawPath = String(storagePath || '');
  if (rawPath.startsWith('supabase://')) {
    const withoutScheme = rawPath.slice('supabase://'.length);
    const slashIdx = withoutScheme.indexOf('/');
    const bucket = withoutScheme.slice(0, slashIdx);
    const fileKey = withoutScheme.slice(slashIdx + 1);
    const sb = getSupabaseClient();
    const { data, error } = await sb.storage.from(bucket).download(fileKey);
    if (error || !data) return null;
    const arrBuf = await data.arrayBuffer();
    return Buffer.from(arrBuf);
  }

  const normalizedRel = rawPath.replace(/^\/+/, '');
  const fullPath = path.resolve(ENV.ROOT_DIR, normalizedRel);
  if (!fullPath.startsWith(ENV.UPLOADS_DIR) || !fs.existsSync(fullPath)) {
    return null;
  }
  return fs.readFileSync(fullPath);
}
