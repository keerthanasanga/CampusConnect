const { queryOne, queryAll, execute } = require('../config/db');

async function listDepartments() {
  return await queryAll(
    `SELECT d.*,
            (SELECT COUNT(*) FROM users u WHERE u.department_id = d.id AND u.role = 'faculty') AS faculty_count,
            (SELECT COUNT(*) FROM complaints c WHERE c.assigned_department_id = d.id) AS complaint_count
     FROM departments d
     ORDER BY d.name ASC`
  );
}

async function findById(id) {
  return await queryOne('SELECT * FROM departments WHERE id = ?', [id]);
}

async function findByNameOrCode(name, code) {
  return await queryOne(
    'SELECT * FROM departments WHERE LOWER(name) = LOWER(?) OR LOWER(code) = LOWER(?)',
    [name.trim(), code.trim()]
  );
}

async function createDepartment({ name, code, description = '', contactEmail = '' }) {
  const result = await execute(
    `INSERT INTO departments (name, code, description, contact_email) VALUES (?, ?, ?, ?)`,
    [name.trim(), code.trim().toUpperCase(), description.trim(), contactEmail.trim()]
  );
  return await findById(result.lastInsertRowid);
}

async function updateDepartment(id, { name, code, description, contactEmail }) {
  const existing = await findById(id);
  if (!existing) return null;
  await execute(
    `UPDATE departments
     SET name = ?, code = ?, description = ?, contact_email = ?
     WHERE id = ?`,
    [
      name !== undefined ? name.trim() : existing.name,
      code !== undefined ? code.trim().toUpperCase() : existing.code,
      description !== undefined ? description.trim() : existing.description,
      contactEmail !== undefined ? contactEmail.trim() : existing.contact_email,
      id
    ]
  );
  return await findById(id);
}

async function deleteDepartment(id) {
  const res = await execute('DELETE FROM departments WHERE id = ?', [id]);
  return res.changes > 0;
}

module.exports = {
  listDepartments,
  findById,
  findByNameOrCode,
  createDepartment,
  updateDepartment,
  deleteDepartment
};
