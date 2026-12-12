const { queryOne, queryAll, execute } = require('../config/db');

async function listCategories({ activeOnly = false } = {}) {
  const where = activeOnly ? 'WHERE c.is_active = 1' : '';
  return await queryAll(
    `SELECT c.*, d.name AS default_department_name, d.code AS default_department_code
     FROM categories c
     LEFT JOIN departments d ON d.id = c.default_department_id
     ${where}
     ORDER BY c.id ASC`
  );
}

async function findById(id) {
  return await queryOne(
    `SELECT c.*, d.name AS default_department_name
     FROM categories c
     LEFT JOIN departments d ON d.id = c.default_department_id
     WHERE c.id = ?`,
    [id]
  );
}

async function findByName(name) {
  return await queryOne('SELECT * FROM categories WHERE LOWER(name) = LOWER(?)', [name.trim()]);
}

function slugify(str) {
  return str
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

async function createCategory({ name, description = '', defaultDepartmentId = null, icon = 'bi-chat-square-text', isActive = true }) {
  const slug = slugify(name);
  const res = await execute(
    `INSERT INTO categories (name, slug, description, default_department_id, icon, is_active)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [name.trim(), slug, description.trim(), defaultDepartmentId || null, icon, isActive ? 1 : 0]
  );
  return await findById(res.lastInsertRowid);
}

async function updateCategory(id, { name, description, defaultDepartmentId, icon, isActive }) {
  const existing = await findById(id);
  if (!existing) return null;
  const nextName = name !== undefined ? name.trim() : existing.name;
  await execute(
    `UPDATE categories
     SET name = ?, slug = ?, description = ?, default_department_id = ?, icon = ?, is_active = ?
     WHERE id = ?`,
    [
      nextName,
      slugify(nextName),
      description !== undefined ? description.trim() : existing.description,
      defaultDepartmentId !== undefined ? (defaultDepartmentId || null) : existing.default_department_id,
      icon !== undefined ? icon : existing.icon,
      isActive !== undefined ? (isActive ? 1 : 0) : existing.is_active,
      id
    ]
  );
  return await findById(id);
}

async function deleteCategory(id) {
  const res = await execute('DELETE FROM categories WHERE id = ?', [id]);
  return res.changes > 0;
}

module.exports = {
  listCategories,
  findById,
  findByName,
  createCategory,
  updateCategory,
  deleteCategory
};
