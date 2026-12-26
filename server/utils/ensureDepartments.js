const { queryOne, execute } = require('../config/db');
const bcrypt = require('bcryptjs');
const env = require('../config/env');

const defaultDepartments = [
  ['Academic Affairs', 'ACAD', 'Curriculum, timetables, exam schedules, and faculty coordination.', 'academics@crestview.edu'],
  ['Campus Infrastructure & Maintenance', 'INFRA', 'Classrooms, labs, Wi-Fi, water coolers, and electrical maintenance.', 'infra@crestview.edu'],
  ['Hostel & Residential Life', 'HOSTEL', 'Dormitory rooms, plumbing, housekeeping, and residential safety.', 'hostel@crestview.edu'],
  ['Dining & Canteen Services', 'CANTEEN', 'Mess hygiene, food quality, pricing, and cafeteria seating.', 'canteen@crestview.edu'],
  ['Campus Transport', 'TRANS', 'College shuttle buses, route timings, and parking facilities.', 'transport@crestview.edu'],
  ['Student Welfare & Discipline', 'SAFETY', 'Campus security, anti-ragging cell, lighting, and conduct.', 'welfare@crestview.edu']
];

async function ensureDepartments() {
  const result = await queryOne('SELECT COUNT(*) AS department_count FROM departments');
  if (Number(result?.department_count || 0) > 0) return;

  for (const [name, code, description, contactEmail] of defaultDepartments) {
    await execute(
      'INSERT INTO departments (name, code, description, contact_email) VALUES (?, ?, ?, ?)',
      [name, code, description, contactEmail]
    );
  }
}

async function ensureBootstrapAdmin() {
  const { fullName, email, password } = env.bootstrapAdmin;
  if (!email || !password) return;
  if (password.length < 8) {
    throw new Error('BOOTSTRAP_ADMIN_PASSWORD must contain at least 8 characters');
  }

  const existingAdmin = await queryOne("SELECT id FROM users WHERE role = 'admin' LIMIT 1");
  if (existingAdmin) return;

  const existingEmail = await queryOne(
    'SELECT id FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1',
    [email.trim()]
  );
  if (existingEmail) {
    throw new Error('BOOTSTRAP_ADMIN_EMAIL is already used by a non-admin account');
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await execute(
    `INSERT INTO users (full_name, email, roll_number, password_hash, role, department_id, avatar_color, phone)
     VALUES (?, ?, NULL, ?, 'admin', NULL, '#16194A', '')`,
    [fullName.trim(), email.trim().toLowerCase(), passwordHash]
  );
}

module.exports = { ensureDepartments, ensureBootstrapAdmin };
