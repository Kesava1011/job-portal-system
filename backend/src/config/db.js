const { Pool } = require('pg');
const path = require('path');
const config = require('./config');

let dbDriver = null; // 'pg' or 'sqlite'
let pgPool = null;
let sqliteDb = null;

function resolvePgSslOption() {
  if (config.pgSsl === 'false') return false;
  if (config.pgSsl === 'true' || config.nodeEnv === 'production') {
    return { rejectUnauthorized: false };
  }
  return false;
}

// Initialize connection
async function initDatabase() {
  // If user provided PostgreSQL configuration or DATABASE_URL, attempt PG connection
  const hasPgConfig = Boolean(config.databaseUrl || process.env.PGDATABASE || process.env.PGHOST);

  if (hasPgConfig) {
    try {
      const ssl = resolvePgSslOption();
      const poolConfig = config.databaseUrl
        ? {
            connectionString: config.databaseUrl,
            ssl,
            connectionTimeoutMillis: 15000,
          }
        : {
            host: config.pgHost,
            port: config.pgPort,
            database: config.pgDatabase,
            user: config.pgUser,
            password: config.pgPassword,
            ssl,
            connectionTimeoutMillis: 15000,
          };

      const testPool = new Pool(poolConfig);
      await testPool.query('SELECT 1');
      pgPool = testPool;
      dbDriver = 'pg';
      console.log('✅ [Database] Successfully connected to PostgreSQL database!');
      return;
    } catch (err) {
      if (config.nodeEnv === 'production' && !config.allowSqliteInProd) {
        throw new Error(`FATAL: Failed to connect to PostgreSQL in production (${err.message}).`);
      }
      console.warn(`⚠️ [Database] Could not connect to PostgreSQL (${err.message}).`);
      console.warn('⚡ [Database] Falling back to Embedded Relational Database (SQLite) for local development.');
    }
  } else {
    if (config.nodeEnv === 'production' && !config.allowSqliteInProd) {
      throw new Error('FATAL: PostgreSQL configuration (DATABASE_URL or PGHOST/PGDATABASE) is required in production.');
    }
    console.log('⚡ [Database] No PostgreSQL DATABASE_URL found. Initializing Relational Embedded Database (SQLite) with identical schema.');
  }

  // SQLite Relational Fallback (loaded lazily so environments omitting optional sqlite3 can run PG cleanly)
  const sqlite3 = require('sqlite3').verbose();
  dbDriver = 'sqlite';
  const dbPath = path.resolve(__dirname, '../../job_portal.db');
  
  return new Promise((resolve, reject) => {
    sqliteDb = new sqlite3.Database(dbPath, (err) => {
      if (err) {
        console.error('❌ Failed to open SQLite database:', err);
        return reject(err);
      }
      // Enable foreign keys
      sqliteDb.run('PRAGMA foreign_keys = ON;', (pragmaErr) => {
        if (pragmaErr) console.warn('Pragma foreign_keys error:', pragmaErr);
        console.log(`✅ [Database] SQLite connected at ${dbPath}`);
        resolve();
      });
    });
  });
}

// Convert PostgreSQL parameterized query ($1, $2) to SQLite format (?) with accurate parameter mapping
function formatQueryAndParamsForSqlite(sql, params) {
  let formatted = sql;
  // Replace ILIKE with LIKE (SQLite LIKE is case-insensitive for ASCII by default)
  formatted = formatted.replace(/\bILIKE\b/gi, 'LIKE');
  // Replace NOW() with CURRENT_TIMESTAMP
  formatted = formatted.replace(/\bNOW\(\)/gi, 'CURRENT_TIMESTAMP');

  const newParams = [];
  formatted = formatted.replace(/\$(\d+)/g, (match, num) => {
    const idx = parseInt(num, 10) - 1;
    newParams.push(params[idx]);
    return '?';
  });

  return { formattedSql: formatted, formattedParams: newParams };
}

// Unified query function (omit params for multi-statement DDL such as schema.sql on PG)
async function query(sql, params) {
  if (dbDriver === 'pg') {
    const res = params === undefined ? await pgPool.query(sql) : await pgPool.query(sql, params);
    return {
      rows: res.rows,
      rowCount: res.rowCount,
    };
  }

  // SQLite execution
  return new Promise((resolve, reject) => {
    if (!sqliteDb) {
      return reject(new Error('Database not initialized yet.'));
    }

    const { formattedSql, formattedParams } = formatQueryAndParamsForSqlite(sql, params || []);
    const trimmed = formattedSql.trim().toUpperCase();

    // SELECT, PRAGMA queries (e.g. table_info), or statements with RETURNING return rows
    if (trimmed.startsWith('SELECT') || (trimmed.startsWith('PRAGMA') && !trimmed.includes('=')) || trimmed.includes('RETURNING')) {
      sqliteDb.all(formattedSql, formattedParams, function (err, rows) {
        if (err) return reject(err);
        resolve({
          rows: rows || [],
          rowCount: rows ? rows.length : 0,
        });
      });
    } else {
      // INSERT, UPDATE, DELETE
      sqliteDb.run(formattedSql, formattedParams, function (err) {
        if (err) return reject(err);
        resolve({
          rows: [{ id: this.lastID }],
          rowCount: this.changes,
          lastID: this.lastID,
        });
      });
    }
  });
}

// Helper to check DB type
function getDriver() {
  return dbDriver;
}

// Return driver-compatible boolean value (PG requires boolean for BOOLEAN columns, SQLite uses 1/0)
function toDbBool(value) {
  const b = Boolean(value);
  return dbDriver === 'pg' ? b : (b ? 1 : 0);
}

module.exports = {
  initDatabase,
  query,
  getDriver,
  toDbBool,
};
