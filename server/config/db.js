const fs = require('fs');
const path = require('path');
const { AsyncLocalStorage } = require('async_hooks');
const env = require('./env');

let dbInstance = null;
let dbReady = null;
const transactionConnection = new AsyncLocalStorage();
let tursoClient = null;
const isMysql = env.dbEngine === 'mysql' && env.nodeEnv !== 'test';
const isTurso = env.dbEngine === 'turso' && env.nodeEnv !== 'test';

if (!['mysql', 'sqlite', 'turso'].includes(env.dbEngine)) {
  throw new Error(
    `Unsupported DB_ENGINE "${env.dbEngine}". Use "sqlite", "mysql", or "turso".`
  );
}
function toPlainObject(row) {
  if (!row || typeof row !== 'object') return row;
  return { ...row };
}
async function initTursoDatabase() {
  console.log('Connecting to Turso database:', env.turso.url);
  if (dbReady) {
    return dbReady;
  }

  if (!env.turso.url || !env.turso.authToken) {
    throw new Error('Turso database URL or authentication token is missing.');
  }

  const { createClient } = require('@libsql/client');

  tursoClient = createClient({
    url: env.turso.url,
    authToken: env.turso.authToken
  });

  dbReady = (async () => {
    await createSchema(tursoClient);
    return tursoClient;
  })().catch(async (err) => {
    await tursoClient.close();
    tursoClient = null;
    dbReady = null;
    throw err;
  });

  return dbReady;
}

 
function getDbPath() {
  if (process.env.NODE_ENV === 'test' && process.env.TEST_DB_PATH) {
    return process.env.TEST_DB_PATH;
  }
  return env.dbPath;
}

function initDatabase(customPath, { force = false } = {}) {
  if (dbInstance && !force && !customPath) {
    return dbReady || dbInstance;
  }
  if (isTurso) {
  return initTursoDatabase();
}
  if (isMysql) {
    const mysql = require('mysql2/promise');
    dbInstance = mysql.createPool({
      ...env.mysql,
      allowPublicKeyRetrieval: true,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      charset: 'utf8mb4',
      dateStrings: true,
      timezone: 'Z'
    });
    dbReady = createMysqlSchema(dbInstance).catch(async (err) => {
      await dbInstance.end();
      dbInstance = null;
      dbReady = null;
      throw err;
    });
    return dbReady;
  }
  const targetPath = customPath || getDbPath();
  const { DatabaseSync } = require('node:sqlite');
  if (targetPath !== ':memory:') {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  dbInstance = new DatabaseSync(targetPath);
  dbInstance.exec('PRAGMA foreign_keys = ON;');
  if (targetPath !== ':memory:') {
    dbInstance.exec('PRAGMA journal_mode = WAL;');
  }

  createSchema(dbInstance);
  return dbInstance;
}

function getDb() {
  if (!dbInstance) {
    return initDatabase();
  }
  return dbInstance;
}
async function closeDb() {
  if (isTurso && tursoClient) {
    await tursoClient.close();
    tursoClient = null;
    dbReady = null;
    return;
  }

  if (dbInstance) {
    if (isMysql) {
      const pool = dbInstance;
      dbInstance = null;
      dbReady = null;
      return pool.end();
    }

    dbInstance.close();
    dbInstance = null;
  }
}

async function queryOne(sql, params = []) {
  if (isMysql) return mysqlQuery(sql, params, true);

  if (isTurso) {
    await dbReady;
    const connection = transactionConnection.getStore() || tursoClient;
    const result = await connection.execute({ sql, args: params });
    return result.rows[0] ? toPlainObject(result.rows[0]) : null;
  }

  const stmt = getDb().prepare(sql);
  const row = stmt.get(...params);
  return row ? toPlainObject(row) : null;
}

async function queryAll(sql, params = []) {
  if (isMysql) return mysqlQuery(sql, params, false);

  if (isTurso) {
    await dbReady;
    const connection = transactionConnection.getStore() || tursoClient;
    const result = await connection.execute({ sql, args: params });
    return result.rows.map(toPlainObject);
  }

  const stmt = getDb().prepare(sql);
  const rows = stmt.all(...params);
  return rows.map(toPlainObject);
}

async function execute(sql, params = []) {
  if (isMysql) return mysqlExecute(sql, params);

  if (isTurso) {
    await dbReady;
    const connection = transactionConnection.getStore() || tursoClient;
    const result = await connection.execute({ sql, args: params });

    return {
      changes: Number(result.rowsAffected || 0),
      lastInsertRowid: Number(result.lastInsertRowid || 0)
    };
  }

  const stmt = getDb().prepare(sql);
  const result = stmt.run(...params);

  return {
    changes: Number(result.changes || 0),
    lastInsertRowid: Number(result.lastInsertRowid || 0)
  };
}

function runTransaction(fn) {
  if (isMysql) return runMysqlTransaction(fn);
  if (isTurso) return runTursoTransaction(fn);

  const db = getDb();
  db.exec('BEGIN IMMEDIATE;');

  try {
    const result = fn();

    if (result && typeof result.then === 'function') {
      return result.then((value) => {
        db.exec('COMMIT;');
        return value;
      }).catch((err) => {
        db.exec('ROLLBACK;');
        throw err;
      });
    }

    db.exec('COMMIT;');
    return result;
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

async function mysqlQuery(sql, params, one) {
  await dbReady;
  const connection = transactionConnection.getStore() || dbInstance;
  const [rows] = await connection.query(sql, params);
  return one ? (rows[0] ? toPlainObject(rows[0]) : null) : rows.map(toPlainObject);
}

async function mysqlExecute(sql, params) {
  await dbReady;
  const connection = transactionConnection.getStore() || dbInstance;
  const [result] = await connection.execute(sql, params);
  return {
    changes: Number(result.affectedRows || 0),
    lastInsertRowid: Number(result.insertId || 0)
  };
}

async function runMysqlTransaction(fn) {
  await dbReady;
  const connection = await dbInstance.getConnection();
  await connection.beginTransaction();
  try {
    const result = await transactionConnection.run(connection, fn);
    await connection.commit();
    return result;
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}
async function runTursoTransaction(fn) {
  await dbReady;

  const transaction = await tursoClient.transaction('write');

  try {
    const result = await transactionConnection.run(transaction, fn);
    await transaction.commit();
    return result;
  } catch (err) {
    await transaction.rollback();
    throw err;
  }
}

async function createMysqlSchema(pool) {
  const statements = [
    `CREATE TABLE IF NOT EXISTS departments (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(150) NOT NULL UNIQUE, code VARCHAR(30) NOT NULL UNIQUE,
      description TEXT, contact_email VARCHAR(254), created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    `CREATE TABLE IF NOT EXISTS users (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      full_name VARCHAR(150) NOT NULL, email VARCHAR(254) NOT NULL UNIQUE,
      roll_number VARCHAR(80) UNIQUE, password_hash VARCHAR(255) NOT NULL,
      role ENUM('student','faculty','admin') NOT NULL,
      department_id INT UNSIGNED NULL, avatar_color VARCHAR(20) DEFAULT '#16194A',
      bio TEXT, phone VARCHAR(50), is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_users_department FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL,
      INDEX idx_users_role_department (role, department_id), INDEX idx_users_active (is_active)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    `CREATE TABLE IF NOT EXISTS password_resets (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, user_id INT UNSIGNED NOT NULL,
      token_hash VARCHAR(255) NOT NULL, expires_at DATETIME NOT NULL, used_at DATETIME NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_password_resets_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      INDEX idx_password_resets_token (token_hash), INDEX idx_password_resets_user (user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    `CREATE TABLE IF NOT EXISTS categories (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, name VARCHAR(120) NOT NULL UNIQUE,
      slug VARCHAR(140) NOT NULL UNIQUE, description TEXT, default_department_id INT UNSIGNED NULL,
      icon VARCHAR(100) DEFAULT 'bi-chat-square-text', is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_categories_department FOREIGN KEY (default_department_id) REFERENCES departments(id) ON DELETE SET NULL,
      INDEX idx_categories_active (is_active)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    `CREATE TABLE IF NOT EXISTS complaints (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, tracking_id VARCHAR(30) NOT NULL UNIQUE,
      topic VARCHAR(120) NOT NULL, urgency ENUM('Low','Medium','High') NOT NULL,
      description TEXT NOT NULL, attachment_path VARCHAR(500), attachment_name VARCHAR(255),
      is_anonymous TINYINT(1) NOT NULL DEFAULT 0, author_id INT UNSIGNED NULL,
      assigned_department_id INT UNSIGNED NULL, assigned_faculty_id INT UNSIGNED NULL,
      status ENUM('Received','Assigned','In progress','Resolved','Closed') NOT NULL DEFAULT 'Received',
      expected_resolution_date DATE NULL, resolution_note TEXT, reopened_count INT NOT NULL DEFAULT 0,
      escalated_to_admin TINYINT(1) NOT NULL DEFAULT 0, escalated_at DATETIME NULL,
      resolved_at DATETIME NULL, closed_at DATETIME NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_complaints_author FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT fk_complaints_department FOREIGN KEY (assigned_department_id) REFERENCES departments(id) ON DELETE SET NULL,
      CONSTRAINT fk_complaints_faculty FOREIGN KEY (assigned_faculty_id) REFERENCES users(id) ON DELETE SET NULL,
      INDEX idx_complaints_status (status), INDEX idx_complaints_dept (assigned_department_id),
      INDEX idx_complaints_author (author_id), INDEX idx_complaints_created (created_at),
      INDEX idx_complaints_escalated (escalated_to_admin)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    `CREATE TABLE IF NOT EXISTS complaint_timeline (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, complaint_id INT UNSIGNED NOT NULL,
      status VARCHAR(30) NOT NULL, comment TEXT NOT NULL, actor_id INT UNSIGNED NULL,
      actor_role VARCHAR(30) DEFAULT 'system', actor_name VARCHAR(150) DEFAULT 'System',
      is_public TINYINT(1) NOT NULL DEFAULT 1, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_timeline_complaint FOREIGN KEY (complaint_id) REFERENCES complaints(id) ON DELETE CASCADE,
      CONSTRAINT fk_timeline_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL,
      INDEX idx_timeline_complaint_created (complaint_id, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    `CREATE TABLE IF NOT EXISTS notices (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, title VARCHAR(255) NOT NULL,
      category VARCHAR(100) NOT NULL, content TEXT NOT NULL, attachment_path VARCHAR(500),
      attachment_name VARCHAR(255), is_pinned TINYINT(1) NOT NULL DEFAULT 0,
      author_id INT UNSIGNED NULL, department_id INT UNSIGNED NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_notices_author FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT fk_notices_department FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL,
      INDEX idx_notices_pinned_created (is_pinned, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    `CREATE TABLE IF NOT EXISTS events (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, title VARCHAR(255) NOT NULL,
      description TEXT NOT NULL, event_date DATETIME NOT NULL, venue VARCHAR(255) NOT NULL,
      category VARCHAR(100) DEFAULT 'Campus Life', banner_path VARCHAR(500),
      max_capacity INT NOT NULL DEFAULT 0, organizer_id INT UNSIGNED NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_events_organizer FOREIGN KEY (organizer_id) REFERENCES users(id) ON DELETE SET NULL,
      INDEX idx_events_date (event_date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    `CREATE TABLE IF NOT EXISTS event_rsvps (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, event_id INT UNSIGNED NOT NULL,
      user_id INT UNSIGNED NOT NULL, status ENUM('attending','cancelled') NOT NULL DEFAULT 'attending',
      note TEXT, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_event_rsvp (event_id,user_id),
      CONSTRAINT fk_rsvps_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
      CONSTRAINT fk_rsvps_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    `CREATE TABLE IF NOT EXISTS lost_found_items (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, item_type ENUM('lost','found') NOT NULL,
      title VARCHAR(255) NOT NULL, category VARCHAR(100) NOT NULL, description TEXT NOT NULL,
      location VARCHAR(255) NOT NULL, item_date DATE NOT NULL, photo_path VARCHAR(500),
      status ENUM('open','returned') NOT NULL DEFAULT 'open', poster_id INT UNSIGNED NOT NULL,
      returned_at DATETIME NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_lost_found_poster FOREIGN KEY (poster_id) REFERENCES users(id) ON DELETE CASCADE,
      INDEX idx_lost_found_status (status), INDEX idx_lost_found_type (item_type)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    `CREATE TABLE IF NOT EXISTS lost_found_contacts (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, item_id INT UNSIGNED NOT NULL,
      sender_id INT UNSIGNED NOT NULL, message TEXT NOT NULL, contact_info VARCHAR(255) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_lost_contacts_item FOREIGN KEY (item_id) REFERENCES lost_found_items(id) ON DELETE CASCADE,
      CONSTRAINT fk_lost_contacts_sender FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
      INDEX idx_lost_contacts_item_created (item_id, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    `CREATE TABLE IF NOT EXISTS lost_found_messages (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, contact_id INT UNSIGNED NOT NULL,
      sender_id INT UNSIGNED NOT NULL, message TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_lost_messages_contact FOREIGN KEY (contact_id) REFERENCES lost_found_contacts(id) ON DELETE CASCADE,
      CONSTRAINT fk_lost_messages_sender FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
      INDEX idx_lost_messages_thread_created (contact_id, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    `CREATE TABLE IF NOT EXISTS polls (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, question VARCHAR(500) NOT NULL,
      description TEXT, category VARCHAR(100) DEFAULT 'Campus Feedback', closes_at DATETIME NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1, created_by INT UNSIGNED NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_polls_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
      INDEX idx_polls_active_created (is_active, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    `CREATE TABLE IF NOT EXISTS poll_options (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, poll_id INT UNSIGNED NOT NULL,
      option_text VARCHAR(255) NOT NULL, sort_order INT NOT NULL DEFAULT 0,
      CONSTRAINT fk_poll_options_poll FOREIGN KEY (poll_id) REFERENCES polls(id) ON DELETE CASCADE,
      INDEX idx_poll_options_poll (poll_id, sort_order)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    `CREATE TABLE IF NOT EXISTS poll_votes (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, poll_id INT UNSIGNED NOT NULL,
      option_id INT UNSIGNED NOT NULL, user_id INT UNSIGNED NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_poll_vote_user (poll_id,user_id),
      CONSTRAINT fk_poll_votes_poll FOREIGN KEY (poll_id) REFERENCES polls(id) ON DELETE CASCADE,
      CONSTRAINT fk_poll_votes_option FOREIGN KEY (option_id) REFERENCES poll_options(id) ON DELETE CASCADE,
      CONSTRAINT fk_poll_votes_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`
  ];
  for (const statement of statements) await pool.query(statement);
}

function createSchema(db) {
  const schemaSql = `
    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      code TEXT NOT NULL UNIQUE,
      description TEXT DEFAULT '',
      contact_email TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      roll_number TEXT UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('student', 'faculty', 'admin')),
      department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      avatar_color TEXT DEFAULT '#16194A',
      bio TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      description TEXT DEFAULT '',
      default_department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      icon TEXT DEFAULT 'bi-chat-square-text',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS complaints (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tracking_id TEXT NOT NULL UNIQUE,
      topic TEXT NOT NULL,
      urgency TEXT NOT NULL CHECK (urgency IN ('Low', 'Medium', 'High')),
      description TEXT NOT NULL,
      attachment_path TEXT,
      attachment_name TEXT,
      is_anonymous INTEGER NOT NULL DEFAULT 0,
      author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      assigned_department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      assigned_faculty_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'Received' CHECK (status IN ('Received', 'Assigned', 'In progress', 'Resolved', 'Closed')),
      expected_resolution_date TEXT,
      resolution_note TEXT DEFAULT '',
      reopened_count INTEGER NOT NULL DEFAULT 0,
      escalated_to_admin INTEGER NOT NULL DEFAULT 0,
      escalated_at TEXT,
      resolved_at TEXT,
      closed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS complaint_timeline (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      complaint_id INTEGER NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      comment TEXT NOT NULL,
      actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      actor_role TEXT DEFAULT 'system',
      actor_name TEXT DEFAULT 'System',
      is_public INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      content TEXT NOT NULL,
      attachment_path TEXT,
      attachment_name TEXT,
      is_pinned INTEGER NOT NULL DEFAULT 0,
      author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      event_date TEXT NOT NULL,
      venue TEXT NOT NULL,
      category TEXT DEFAULT 'Campus Life',
      banner_path TEXT,
      max_capacity INTEGER DEFAULT 0,
      organizer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS event_rsvps (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'attending' CHECK (status IN ('attending', 'cancelled')),
      note TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(event_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS lost_found_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_type TEXT NOT NULL CHECK (item_type IN ('lost', 'found')),
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      location TEXT NOT NULL,
      item_date TEXT NOT NULL,
      photo_path TEXT,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'returned')),
      poster_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      returned_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS lost_found_contacts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL REFERENCES lost_found_items(id) ON DELETE CASCADE,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      message TEXT NOT NULL,
      contact_info TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS lost_found_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      contact_id INTEGER NOT NULL REFERENCES lost_found_contacts(id) ON DELETE CASCADE,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS polls (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      question TEXT NOT NULL,
      description TEXT DEFAULT '',
      category TEXT DEFAULT 'Campus Feedback',
      closes_at TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS poll_options (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      poll_id INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
      option_text TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS poll_votes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      poll_id INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
      option_id INTEGER NOT NULL REFERENCES poll_options(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(poll_id, user_id)
    );

    CREATE INDEX IF NOT EXISTS idx_complaints_tracking ON complaints(tracking_id);
    CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints(status);
    CREATE INDEX IF NOT EXISTS idx_complaints_dept ON complaints(assigned_department_id);
    CREATE INDEX IF NOT EXISTS idx_complaints_author ON complaints(author_id);
    CREATE INDEX IF NOT EXISTS idx_notices_pinned ON notices(is_pinned);
    CREATE INDEX IF NOT EXISTS idx_events_date ON events(event_date);
    CREATE INDEX IF NOT EXISTS idx_lost_found_status ON lost_found_items(status);
  `;

  if (typeof db.exec === 'function') {
    db.exec(schemaSql);
    return;
  }

  return db.executeMultiple(schemaSql);
}

module.exports = {
  initDatabase,
  getDb,
  closeDb,
  queryOne,
  queryAll,
  execute,
  runTransaction,
  isMysql: () => isMysql,
  isTurso: () => isTurso
};