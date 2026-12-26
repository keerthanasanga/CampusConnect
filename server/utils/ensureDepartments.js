const { queryOne, execute } = require('../config/db');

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

module.exports = { ensureDepartments };
