const { queryOne, queryAll, execute, runTransaction } = require('../config/db');
const { generateTrackingId } = require('../utils/trackingId');

const VALID_STATUSES = ['Received', 'Assigned', 'In progress', 'Resolved', 'Closed'];
const VALID_URGENCIES = ['Low', 'Medium', 'High'];

function formatComplaint(row) {
  if (!row) return null;
  const isAnonymous = Boolean(row.is_anonymous);
  return {
    id: row.id,
    trackingId: row.tracking_id,
    topic: row.topic,
    urgency: row.urgency,
    description: row.description,
    attachmentUrl: row.attachment_path || null,
    attachmentName: row.attachment_name || null,
    isAnonymous,
    author: isAnonymous
      ? null
      : (row.author_id
          ? {
              id: row.author_id,
              fullName: row.author_name,
              email: row.author_email,
              rollNumber: row.author_roll_number
            }
          : null),
    assignedDepartmentId: row.assigned_department_id || null,
    assignedDepartmentName: row.assigned_department_name || null,
    assignedDepartmentCode: row.assigned_department_code || null,
    assignedFacultyId: row.assigned_faculty_id || null,
    assignedFacultyName: row.assigned_faculty_name || null,
    status: row.status,
    expectedResolutionDate: row.expected_resolution_date || null,
    resolutionNote: row.resolution_note || '',
    reopenedCount: row.reopened_count || 0,
    escalatedToAdmin: Boolean(row.escalated_to_admin),
    escalatedAt: row.escalated_at || null,
    resolvedAt: row.resolved_at || null,
    closedAt: row.closed_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function getBaseComplaintQuery() {
  return `
    SELECT c.*,
           CASE WHEN c.is_anonymous = 1 THEN NULL ELSE u.full_name END AS author_name,
           CASE WHEN c.is_anonymous = 1 THEN NULL ELSE u.email END AS author_email,
           CASE WHEN c.is_anonymous = 1 THEN NULL ELSE u.roll_number END AS author_roll_number,
           d.name AS assigned_department_name,
           d.code AS assigned_department_code,
           f.full_name AS assigned_faculty_name
    FROM complaints c
    LEFT JOIN users u ON u.id = c.author_id AND c.is_anonymous = 0
    LEFT JOIN departments d ON d.id = c.assigned_department_id
    LEFT JOIN users f ON f.id = c.assigned_faculty_id
  `;
}

async function createComplaint({
  topic,
  urgency,
  description,
  attachmentPath = null,
  attachmentName = null,
  isAnonymous = false,
  authorId = null,
  assignedDepartmentId = null
}) {
  return runTransaction(async () => {
    const trackingId = await generateTrackingId();
    const anonymousFlag = isAnonymous ? 1 : 0;
    // CRITICAL ANONYMITY GUARANTEE: never persist author_id when isAnonymous is true
    const storedAuthorId = anonymousFlag ? null : (authorId || null);

    const initialStatus = assignedDepartmentId ? 'Assigned' : 'Received';
    const res = await execute(
      `INSERT INTO complaints (
        tracking_id, topic, urgency, description, attachment_path, attachment_name,
        is_anonymous, author_id, assigned_department_id, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        trackingId,
        topic.trim(),
        urgency,
        description.trim(),
        attachmentPath,
        attachmentName,
        anonymousFlag,
        storedAuthorId,
        assignedDepartmentId || null,
        initialStatus
      ]
    );

    const complaintId = res.lastInsertRowid;

    await execute(
      `INSERT INTO complaint_timeline (complaint_id, status, comment, actor_id, actor_role, actor_name, is_public)
       VALUES (?, 'Received', ?, ?, ?, ?, 1)`,
      [
        complaintId,
        'Complaint received and logged into VoiceBox.',
        storedAuthorId,
        anonymousFlag ? 'anonymous' : 'student',
        anonymousFlag ? 'Anonymous Student' : 'Student'
      ]
    );

    if (assignedDepartmentId) {
      const dept = await queryOne('SELECT name FROM departments WHERE id = ?', [assignedDepartmentId]);
      await execute(
        `INSERT INTO complaint_timeline (complaint_id, status, comment, actor_id, actor_role, actor_name, is_public)
         VALUES (?, 'Assigned', ?, NULL, 'system', 'VoiceBox Auto-Router', 1)`,
        [
          complaintId,
          `Automatically routed to ${dept ? dept.name : 'relevant department'}.`
        ]
      );
    }

    return await findById(complaintId);
  });
}

async function findById(id) {
  const row = await queryOne(`${getBaseComplaintQuery()} WHERE c.id = ?`, [id]);
  return formatComplaint(row);
}

async function findByTrackingId(trackingId) {
  const row = await queryOne(
    `${getBaseComplaintQuery()} WHERE UPPER(c.tracking_id) = UPPER(?)`,
    [trackingId.trim()]
  );
  return formatComplaint(row);
}

async function getTimeline(complaintId, { includeInternal = false } = {}) {
  const internalClause = includeInternal ? '' : 'AND t.is_public = 1';
  const rows = await queryAll(
    `SELECT t.id, t.complaint_id, t.status, t.comment, t.actor_role, t.actor_name, t.is_public, t.created_at
     FROM complaint_timeline t
     WHERE t.complaint_id = ? ${internalClause}
     ORDER BY t.created_at ASC, t.id ASC`,
    [complaintId]
  );
  return rows.map((r) => ({
    id: r.id,
    status: r.status,
    comment: r.comment,
    actorRole: r.actor_role,
    actorName: r.actor_name,
    isPublic: Boolean(r.is_public),
    createdAt: r.created_at
  }));
}

function buildFilterWhere({
  authorId,
  departmentId,
  status,
  topic,
  urgency,
  search,
  fromDate,
  toDate,
  escalatedOnly
}) {
  const conditions = [];
  const params = [];

  if (authorId !== undefined && authorId !== null) {
    conditions.push('c.author_id = ? AND c.is_anonymous = 0');
    params.push(authorId);
  }
  if (departmentId) {
    conditions.push('c.assigned_department_id = ?');
    params.push(Number(departmentId));
  }
  if (status) {
    conditions.push('c.status = ?');
    params.push(status);
  }
  if (topic) {
    conditions.push('LOWER(c.topic) = LOWER(?)');
    params.push(topic.trim());
  }
  if (urgency) {
    conditions.push('c.urgency = ?');
    params.push(urgency);
  }
  if (search) {
    conditions.push('(c.tracking_id LIKE ? OR c.description LIKE ? OR c.topic LIKE ?)');
    const q = `%${search.trim()}%`;
    params.push(q, q, q);
  }
  if (fromDate) {
    conditions.push('date(c.created_at) >= date(?)');
    params.push(fromDate);
  }
  if (toDate) {
    conditions.push('date(c.created_at) <= date(?)');
    params.push(toDate);
  }
  if (escalatedOnly) {
    conditions.push('c.escalated_to_admin = 1');
  }

  return {
    whereClause: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '',
    params
  };
}

async function listComplaints(filters = {}, { page = 1, limit = 15 } = {}) {
  const { whereClause, params } = buildFilterWhere(filters);
  const countRow = await queryOne(`SELECT COUNT(*) AS total FROM complaints c ${whereClause}`, params);
  const total = countRow ? countRow.total : 0;
  const offset = (page - 1) * limit;

  const rows = await queryAll(
    `${getBaseComplaintQuery()}
     ${whereClause}
     ORDER BY
       CASE c.urgency WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END,
       c.created_at DESC,
       c.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  return {
    items: rows.map(formatComplaint),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    }
  };
}

async function listAllForExport(filters = {}) {
  const { whereClause, params } = buildFilterWhere(filters);
  const rows = await queryAll(
    `${getBaseComplaintQuery()}
     ${whereClause}
     ORDER BY c.created_at DESC, c.id DESC`,
    params
  );
  return rows.map(formatComplaint);
}

async function assignComplaint(complaintId, { departmentId, facultyId = null, actor, comment = '' }) {
  return runTransaction(async () => {
    const existing = await findById(complaintId);
    if (!existing) return null;

    const dept = await queryOne('SELECT * FROM departments WHERE id = ?', [departmentId]);
    if (!dept) return null;

    const nextStatus = existing.status === 'Received' ? 'Assigned' : existing.status;
    await execute(
      `UPDATE complaints
       SET assigned_department_id = ?,
           assigned_faculty_id = COALESCE(?, assigned_faculty_id),
           status = ?,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [departmentId, facultyId || null, nextStatus, complaintId]
    );

    const note = comment.trim() || `Assigned to ${dept.name} (${dept.code}).`;
    await execute(
      `INSERT INTO complaint_timeline (complaint_id, status, comment, actor_id, actor_role, actor_name, is_public)
       VALUES (?, ?, ?, ?, ?, ?, 1)`,
      [complaintId, nextStatus, note, actor.id, actor.role, actor.full_name]
    );

    return await findById(complaintId);
  });
}

async function updateComplaintStatus(complaintId, {
  status,
  comment = '',
  expectedResolutionDate = undefined,
  isPublic = true,
  actor
}) {
  return runTransaction(async () => {
    const existing = await findById(complaintId);
    if (!existing) return null;

    const nextStatus = status || existing.status;
    const nextExpected = expectedResolutionDate !== undefined
      ? (expectedResolutionDate || null)
      : existing.expectedResolutionDate;

    const resolvedAtSql = nextStatus === 'Resolved' ? 'CURRENT_TIMESTAMP' : 'resolved_at';
    const closedAtSql = nextStatus === 'Closed' ? 'CURRENT_TIMESTAMP' : 'closed_at';

    await execute(
      `UPDATE complaints
       SET status = ?,
           expected_resolution_date = ?,
           resolution_note = CASE WHEN ? != '' AND ? IN ('Resolved', 'Closed') THEN ? ELSE resolution_note END,
           resolved_at = ${resolvedAtSql},
           closed_at = ${closedAtSql},
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [nextStatus, nextExpected, comment.trim(), nextStatus, comment.trim(), complaintId]
    );

    const timelineComment = comment.trim() || `Status updated to ${nextStatus}.`;
    await execute(
      `INSERT INTO complaint_timeline (complaint_id, status, comment, actor_id, actor_role, actor_name, is_public)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [complaintId, nextStatus, timelineComment, actor.id, actor.role, actor.full_name, isPublic ? 1 : 0]
    );

    return await findById(complaintId);
  });
}

async function studentConfirmOrReopen(complaintId, { action, reason = '', actor }) {
  return runTransaction(async () => {
    const existing = await findById(complaintId);
    if (!existing) return null;

    if (action === 'confirm') {
      await execute(
        `UPDATE complaints
         SET status = 'Closed', closed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [complaintId]
      );
      await execute(
        `INSERT INTO complaint_timeline (complaint_id, status, comment, actor_id, actor_role, actor_name, is_public)
         VALUES (?, 'Closed', ?, ?, 'student', ?, 1)`,
        [
          complaintId,
          reason.trim() || 'Student confirmed resolution and closed the complaint.',
          actor.id,
          actor.full_name
        ]
      );
    } else {
      await execute(
        `UPDATE complaints
         SET status = 'In progress',
             reopened_count = reopened_count + 1,
             resolved_at = NULL,
             closed_at = NULL,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [complaintId]
      );
      await execute(
        `INSERT INTO complaint_timeline (complaint_id, status, comment, actor_id, actor_role, actor_name, is_public)
         VALUES (?, 'In progress', ?, ?, 'student', ?, 1)`,
        [
          complaintId,
          reason.trim() ? `Complaint reopened by student: ${reason.trim()}` : 'Complaint reopened by student for further review.',
          actor.id,
          actor.full_name
        ]
      );
    }

    return await findById(complaintId);
  });
}

async function getRawAuthorEmail(complaintId) {
  const row = await queryOne(
    `SELECT c.is_anonymous, u.email, u.full_name
     FROM complaints c
     LEFT JOIN users u ON u.id = c.author_id
     WHERE c.id = ?`,
    [complaintId]
  );
  if (!row || row.is_anonymous || !row.email) return null;
  return { email: row.email, fullName: row.full_name };
}

async function escalateOverdueComplaints(days = 7) {
  const overdue = await queryAll(
    `SELECT * FROM complaints
     WHERE status IN ('Received', 'Assigned', 'In progress')
       AND escalated_to_admin = 0
       AND created_at <= ?`,
    [new Date(Date.now() - days * 86400000).toISOString().slice(0, 19).replace('T', ' ')]
  );

  if (!overdue.length) return [];

  return runTransaction(async () => {
    for (const item of overdue) {
      await execute(
        `UPDATE complaints
         SET escalated_to_admin = 1,
             escalated_at = CURRENT_TIMESTAMP,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [item.id]
      );
      await execute(
        `INSERT INTO complaint_timeline (complaint_id, status, comment, actor_id, actor_role, actor_name, is_public)
         VALUES (?, ?, ?, NULL, 'system', 'VoiceBox Escalation Monitor', 1)`,
        [
          item.id,
          item.status,
          `Automatically escalated to Admin after ${days} days without resolution.`
        ]
      );
    }
    return Promise.all(overdue.map((o) => findById(o.id)));
  });
}

async function getComplaintStats() {
  const totals = await queryOne(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status IN ('Resolved', 'Closed') THEN 1 ELSE 0 END) AS resolved,
      SUM(CASE WHEN status IN ('Received', 'Assigned', 'In progress') THEN 1 ELSE 0 END) AS active,
      SUM(CASE WHEN escalated_to_admin = 1 AND status NOT IN ('Resolved', 'Closed') THEN 1 ELSE 0 END) AS escalated,
      SUM(CASE WHEN urgency = 'High' AND status NOT IN ('Resolved', 'Closed') THEN 1 ELSE 0 END) AS high_urgency_open
    FROM complaints
  `);
  const byTopic = await queryAll(`
    SELECT topic, COUNT(*) AS count
    FROM complaints
    GROUP BY topic
    ORDER BY count DESC
  `);
  const byStatus = await queryAll(`
    SELECT status, COUNT(*) AS count
    FROM complaints
    GROUP BY status
  `);
  return {
    total: totals ? totals.total : 0,
    resolved: totals ? (totals.resolved || 0) : 0,
    active: totals ? (totals.active || 0) : 0,
    escalated: totals ? (totals.escalated || 0) : 0,
    highUrgencyOpen: totals ? (totals.high_urgency_open || 0) : 0,
    byTopic,
    byStatus
  };
}

module.exports = {
  VALID_STATUSES,
  VALID_URGENCIES,
  createComplaint,
  findById,
  findByTrackingId,
  getTimeline,
  listComplaints,
  listAllForExport,
  assignComplaint,
  updateComplaintStatus,
  studentConfirmOrReopen,
  getRawAuthorEmail,
  escalateOverdueComplaints,
  getComplaintStats
};
