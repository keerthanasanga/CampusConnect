const { queryOne, queryAll, execute } = require('../config/db');

const SAFE_USER_SELECT = `
  u.id, u.full_name, u.email, u.roll_number, u.role, u.department_id,
  d.name AS department_name, d.code AS department_code,
  u.avatar_color, u.bio, u.phone, u.is_active, u.created_at, u.updated_at
`;

async function findByEmailWithPassword(email) {
  return await queryOne(
    `SELECT u.*, d.name AS department_name, d.code AS department_code
     FROM users u
     LEFT JOIN departments d ON d.id = u.department_id
     WHERE LOWER(u.email) = LOWER(?)`,
    [email.trim()]
  );
}

async function findById(id) {
  return await queryOne(
    `SELECT ${SAFE_USER_SELECT}
     FROM users u
     LEFT JOIN departments d ON d.id = u.department_id
     WHERE u.id = ?`,
    [id]
  );
}

async function findByRollNumber(rollNumber) {
  if (!rollNumber) return null;
  return await queryOne(
    `SELECT ${SAFE_USER_SELECT}
     FROM users u
     LEFT JOIN departments d ON d.id = u.department_id
     WHERE LOWER(u.roll_number) = LOWER(?)`,
    [rollNumber.trim()]
  );
}

async function createUser({
  fullName,
  email,
  rollNumber = null,
  passwordHash,
  role = 'student',
  departmentId = null,
  avatarColor = '#16194A',
  phone = ''
}) {
  const result = await execute(
    `INSERT INTO users (full_name, email, roll_number, password_hash, role, department_id, avatar_color, phone)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      fullName.trim(),
      email.trim().toLowerCase(),
      rollNumber ? rollNumber.trim().toUpperCase() : null,
      passwordHash,
      role,
      departmentId || null,
      avatarColor,
      phone || ''
    ]
  );
  return await findById(result.lastInsertRowid);
}

async function updateProfile(userId, { fullName, phone, bio, departmentId }) {
  await execute(
    `UPDATE users
     SET full_name = COALESCE(?, full_name),
         phone = COALESCE(?, phone),
         bio = COALESCE(?, bio),
         department_id = COALESCE(?, department_id),
         updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [
      fullName !== undefined ? fullName.trim() : null,
      phone !== undefined ? phone.trim() : null,
      bio !== undefined ? bio.trim() : null,
      departmentId !== undefined ? (departmentId || null) : null,
      userId
    ]
  );
  return await findById(userId);
}

async function updatePassword(userId, passwordHash) {
  await execute(
    `UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
    [passwordHash, userId]
  );
}

async function listUsers({ search = '', role = '', departmentId = '', page = 1, limit = 20 }) {
  const conditions = [];
  const params = [];

  if (search) {
    conditions.push("(u.full_name LIKE ? OR u.email LIKE ? OR COALESCE(u.roll_number, '') LIKE ?)");
    const q = `%${search.trim()}%`;
    params.push(q, q, q);
  }
  if (role) {
    conditions.push('u.role = ?');
    params.push(role);
  }
  if (departmentId) {
    conditions.push('u.department_id = ?');
    params.push(Number(departmentId));
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const countRow = await queryOne(`SELECT COUNT(*) AS total FROM users u ${whereClause}`, params);
  const total = countRow ? countRow.total : 0;
  const offset = (page - 1) * limit;

  const items = await queryAll(
    `SELECT ${SAFE_USER_SELECT}
     FROM users u
     LEFT JOIN departments d ON d.id = u.department_id
     ${whereClause}
     ORDER BY u.created_at DESC, u.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    }
  };
}

async function adminUpdateUser(userId, { role, departmentId, isActive }) {
  const existing = await findById(userId);
  if (!existing) return null;

  const nextRole = role !== undefined ? role : existing.role;
  const nextDept = departmentId !== undefined ? (departmentId || null) : existing.department_id;
  const nextActive = isActive !== undefined ? (isActive ? 1 : 0) : existing.is_active;

  await execute(
    `UPDATE users
     SET role = ?, department_id = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [nextRole, nextDept, nextActive, userId]
  );
  return await findById(userId);
}

async function createPasswordReset(userId, tokenHash, expiresAt) {
  await execute('DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL', [userId]);
  await execute(
    `INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)`,
    [userId, tokenHash, expiresAt]
  );
}

async function findValidPasswordReset(tokenHash) {
  return await queryOne(
    `SELECT * FROM password_resets
     WHERE token_hash = ? AND used_at IS NULL AND expires_at > CURRENT_TIMESTAMP`,
    [tokenHash]
  );
}

async function markPasswordResetUsed(resetId) {
  await execute(`UPDATE password_resets SET used_at = CURRENT_TIMESTAMP WHERE id = ?`, [resetId]);
}

async function getAdminEmails() {
  return await queryAll(`SELECT email, full_name FROM users WHERE role = 'admin' AND is_active = 1`);
}

module.exports = {
  findByEmailWithPassword,
  findById,
  findByRollNumber,
  createUser,
  updateProfile,
  updatePassword,
  listUsers,
  adminUpdateUser,
  createPasswordReset,
  findValidPasswordReset,
  markPasswordResetUsed,
  getAdminEmails
};
