import fs from 'node:fs';
import path from 'node:path';
import initSqlJs from 'sql.js';
import { ENV } from '../config/env.js';
import {
  SEED_BEN_THU_HUONG,
  SEED_BO_PHAN,
  SEED_CHUNG_TU,
  SEED_HAN_MUC,
  SEED_HO_SO_LC,
  SEED_KHACH_HANG_DN,
  SEED_KY_QUY,
  SEED_LICH_SU_XU_LY,
  SEED_LOAI_CHUNG_TU,
  SEED_LOAI_LC,
  SEED_NGAN_HANG_LIEN_QUAN,
  SEED_NHAN_VIEN,
  SEED_PHE_DUYET,
  SEED_PHI_MO_LC,
  SEED_THU_TIN_DUNG,
  SEED_TRANG_THAI,
  SEED_VAI_TRO,
  SEED_YEU_CAU_BO_SUNG,
  buildSeedAccounts,
} from './seed-data.js';

let dbInstance = null;

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function insertRows(db, tableName, rows) {
  if (!rows.length) return;
  const columns = Object.keys(rows[0]);
  const placeholders = columns.map(() => '?').join(', ');
  const sql = `INSERT INTO ${tableName} (${columns.join(', ')}) VALUES (${placeholders})`;
  const stmt = db.prepare(sql);
  try {
    for (const row of rows) {
      stmt.run(columns.map((col) => (row[col] === undefined ? null : row[col])));
    }
  } finally {
    stmt.free();
  }
}

export function persistDb() {
  if (!dbInstance) return;
  ensureDir(path.dirname(ENV.DB_FILE));
  const data = dbInstance.export();
  fs.writeFileSync(ENV.DB_FILE, Buffer.from(data));
}

export function seedDatabase(db) {
  db.run('BEGIN TRANSACTION');
  try {
    insertRows(db, 'BOPHAN', SEED_BO_PHAN);
    insertRows(db, 'VAITRO', SEED_VAI_TRO);
    insertRows(db, 'NHANVIEN', SEED_NHAN_VIEN);
    insertRows(db, 'KHACHHANGDN', SEED_KHACH_HANG_DN);
    insertRows(db, 'BENTHUHUONG', SEED_BEN_THU_HUONG);
    insertRows(db, 'NGANHANGLIENQUAN', SEED_NGAN_HANG_LIEN_QUAN);
    insertRows(db, 'LOAILC', SEED_LOAI_LC);
    insertRows(db, 'TRANGTHAI', SEED_TRANG_THAI);
    insertRows(db, 'HANMUC', SEED_HAN_MUC);
    insertRows(db, 'LOAICHUNGTU', SEED_LOAI_CHUNG_TU);
    insertRows(db, 'HOSOLC', SEED_HO_SO_LC);
    insertRows(db, 'CHUNGTU', SEED_CHUNG_TU);
    insertRows(db, 'YEUCAUBOSUNG', SEED_YEU_CAU_BO_SUNG);
    insertRows(db, 'KYQUY', SEED_KY_QUY);
    insertRows(db, 'PHIMOLC', SEED_PHI_MO_LC);
    insertRows(db, 'PHEDUYET', SEED_PHE_DUYET);
    insertRows(db, 'THUTINDUNG', SEED_THU_TIN_DUNG);
    insertRows(db, 'LICHSUXULY', SEED_LICH_SU_XU_LY);
    insertRows(db, 'TAIKHOAN', buildSeedAccounts());
    db.run('COMMIT');
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  }
}

export async function initDatabase({ forceReset = false } = {}) {
  if (dbInstance && !forceReset) return dbInstance;

  const SQL = await initSqlJs();
  ensureDir(path.dirname(ENV.DB_FILE));
  ensureDir(ENV.UPLOADS_DIR);

  if (forceReset && fs.existsSync(ENV.DB_FILE)) {
    fs.unlinkSync(ENV.DB_FILE);
  }

  const hasExistingFile = fs.existsSync(ENV.DB_FILE);
  const fileBuffer = hasExistingFile ? fs.readFileSync(ENV.DB_FILE) : null;
  dbInstance = fileBuffer ? new SQL.Database(fileBuffer) : new SQL.Database();

  const schemaSql = fs.readFileSync(ENV.SCHEMA_SQLITE_PATH, 'utf8');
  dbInstance.run(schemaSql);

  const countRow = queryOne('SELECT COUNT(*) AS cnt FROM TRANGTHAI');
  if (!countRow || Number(countRow.cnt) === 0) {
    seedDatabase(dbInstance);
    persistDb();
  }

  return dbInstance;
}

export function getDb() {
  if (!dbInstance) {
    throw new Error('Database has not been initialized. Call initDatabase() first.');
  }
  return dbInstance;
}

export function queryAll(sql, params = []) {
  const db = getDb();
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params);
    const rows = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject());
    }
    return rows;
  } finally {
    stmt.free();
  }
}

export function queryOne(sql, params = []) {
  const rows = queryAll(sql, params);
  return rows[0] || null;
}

export function execute(sql, params = [], { autoPersist = true } = {}) {
  const db = getDb();
  const stmt = db.prepare(sql);
  try {
    stmt.run(params);
  } finally {
    stmt.free();
  }
  if (autoPersist) {
    persistDb();
  }
}

export function runInTransaction(fn) {
  const db = getDb();
  db.run('BEGIN TRANSACTION');
  try {
    const result = fn();
    db.run('COMMIT');
    persistDb();
    return result;
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  }
}
