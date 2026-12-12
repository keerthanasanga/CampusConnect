const { queryOne, queryAll, execute } = require('../config/db');

function formatNotice(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    content: row.content,
    attachmentUrl: row.attachment_path || null,
    attachmentName: row.attachment_name || null,
    isPinned: Boolean(row.is_pinned),
    authorId: row.author_id,
    authorName: row.author_name || 'Campus Administration',
    authorRole: row.author_role || 'admin',
    departmentId: row.department_id || null,
    departmentName: row.department_name || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

async function createNotice({
  title,
  category,
  content,
  attachmentPath = null,
  attachmentName = null,
  isPinned = false,
  authorId,
  departmentId = null
}) {
  const res = await execute(
    `INSERT INTO notices (title, category, content, attachment_path, attachment_name, is_pinned, author_id, department_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      title.trim(),
      category.trim(),
      content.trim(),
      attachmentPath,
      attachmentName,
      isPinned ? 1 : 0,
      authorId,
      departmentId || null
    ]
  );
  return await findById(res.lastInsertRowid);
}

async function findById(id) {
  const row = await queryOne(
    `SELECT n.*, u.full_name AS author_name, u.role AS author_role, d.name AS department_name
     FROM notices n
     LEFT JOIN users u ON u.id = n.author_id
     LEFT JOIN departments d ON d.id = n.department_id
     WHERE n.id = ?`,
    [id]
  );
  return formatNotice(row);
}

async function listNotices({ category = '', search = '', pinnedOnly = false, page = 1, limit = 12 } = {}) {
  const conditions = [];
  const params = [];

  if (category) {
    conditions.push('LOWER(n.category) = LOWER(?)');
    params.push(category.trim());
  }
  if (search) {
    conditions.push('(n.title LIKE ? OR n.content LIKE ?)');
    const q = `%${search.trim()}%`;
    params.push(q, q);
  }
  if (pinnedOnly) {
    conditions.push('n.is_pinned = 1');
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const countRow = await queryOne(`SELECT COUNT(*) AS total FROM notices n ${whereClause}`, params);
  const total = countRow ? countRow.total : 0;
  const offset = (page - 1) * limit;

  const rows = await queryAll(
    `SELECT n.*, u.full_name AS author_name, u.role AS author_role, d.name AS department_name
     FROM notices n
     LEFT JOIN users u ON u.id = n.author_id
     LEFT JOIN departments d ON d.id = n.department_id
     ${whereClause}
     ORDER BY n.is_pinned DESC, n.created_at DESC, n.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  return {
    items: rows.map(formatNotice),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    }
  };
}

async function updateNotice(id, { title, category, content, isPinned }) {
  const existing = await queryOne('SELECT * FROM notices WHERE id = ?', [id]);
  if (!existing) return null;
  await execute(
    `UPDATE notices
     SET title = ?, category = ?, content = ?, is_pinned = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [
      title !== undefined ? title.trim() : existing.title,
      category !== undefined ? category.trim() : existing.category,
      content !== undefined ? content.trim() : existing.content,
      isPinned !== undefined ? (isPinned ? 1 : 0) : existing.is_pinned,
      id
    ]
  );
  return await findById(id);
}

async function deleteNotice(id) {
  const res = await execute('DELETE FROM notices WHERE id = ?', [id]);
  return res.changes > 0;
}

module.exports = {
  createNotice,
  findById,
  listNotices,
  updateNotice,
  deleteNotice
};
