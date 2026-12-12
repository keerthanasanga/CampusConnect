const { queryOne, queryAll, execute } = require('../config/db');

async function formatEvent(row, currentUserId = null) {
  if (!row) return null;
  let userRsvpStatus = null;
  if (currentUserId) {
    const rsvp = await queryOne(
      'SELECT status FROM event_rsvps WHERE event_id = ? AND user_id = ?',
      [row.id, currentUserId]
    );
    userRsvpStatus = rsvp ? rsvp.status : null;
  }
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    eventDate: row.event_date,
    venue: row.venue,
    category: row.category,
    bannerUrl: row.banner_path || null,
    maxCapacity: row.max_capacity || 0,
    organizerId: row.organizer_id,
    organizerName: row.organizer_name || 'Campus Events Team',
    attendeeCount: row.attendee_count || 0,
    isRegistered: userRsvpStatus === 'attending',
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

async function createEvent({
  title,
  description,
  eventDate,
  venue,
  category = 'Campus Life',
  bannerPath = null,
  maxCapacity = 0,
  organizerId
}) {
  const normalizedEventDate = eventDate.replace('T', ' ').length === 16
    ? `${eventDate.replace('T', ' ')}:00`
    : eventDate.replace('T', ' ');
  const res = await execute(
    `INSERT INTO events (title, description, event_date, venue, category, banner_path, max_capacity, organizer_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      title.trim(),
      description.trim(),
      normalizedEventDate,
      venue.trim(),
      category.trim(),
      bannerPath,
      Number(maxCapacity) || 0,
      organizerId
    ]
  );
  return await findById(res.lastInsertRowid);
}

async function findById(id, currentUserId = null) {
  const row = await queryOne(
    `SELECT e.*, u.full_name AS organizer_name,
            (SELECT COUNT(*) FROM event_rsvps r WHERE r.event_id = e.id AND r.status = 'attending') AS attendee_count
     FROM events e
     LEFT JOIN users u ON u.id = e.organizer_id
     WHERE e.id = ?`,
    [id]
  );
  return formatEvent(row, currentUserId);
}

async function listEvents({ search = '', category = '', upcomingOnly = false, page = 1, limit = 12, currentUserId = null } = {}) {
  const conditions = [];
  const params = [];

  if (search) {
    conditions.push('(e.title LIKE ? OR e.description LIKE ? OR e.venue LIKE ?)');
    const q = `%${search.trim()}%`;
    params.push(q, q, q);
  }
  if (category) {
    conditions.push('LOWER(e.category) = LOWER(?)');
    params.push(category.trim());
  }
  if (upcomingOnly) {
    conditions.push('e.event_date >= ?');
    params.push(new Date(Date.now() - 86400000).toISOString().slice(0, 16));
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const countRow = await queryOne(`SELECT COUNT(*) AS total FROM events e ${whereClause}`, params);
  const total = countRow ? countRow.total : 0;
  const offset = (page - 1) * limit;

  const rows = await queryAll(
    `SELECT e.*, u.full_name AS organizer_name,
            (SELECT COUNT(*) FROM event_rsvps r WHERE r.event_id = e.id AND r.status = 'attending') AS attendee_count
     FROM events e
     LEFT JOIN users u ON u.id = e.organizer_id
     ${whereClause}
     ORDER BY e.event_date ASC, e.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  return {
    items: await Promise.all(rows.map((row) => formatEvent(row, currentUserId))),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    }
  };
}

async function rsvpEvent(eventId, userId, { status = 'attending', note = '' } = {}) {
  const existing = await queryOne(
    'SELECT * FROM event_rsvps WHERE event_id = ? AND user_id = ?',
    [eventId, userId]
  );
  if (existing) {
    await execute(
      'UPDATE event_rsvps SET status = ?, note = ? WHERE id = ?',
      [status, note.trim(), existing.id]
    );
  } else {
    await execute(
      'INSERT INTO event_rsvps (event_id, user_id, status, note) VALUES (?, ?, ?, ?)',
      [eventId, userId, status, note.trim()]
    );
  }
  return await findById(eventId, userId);
}

async function listAttendees(eventId) {
  return await queryAll(
    `SELECT r.id, r.status, r.note, r.created_at AS registered_at,
            u.id AS user_id, u.full_name, u.email, u.roll_number, d.name AS department_name
     FROM event_rsvps r
     JOIN users u ON u.id = r.user_id
     LEFT JOIN departments d ON d.id = u.department_id
     WHERE r.event_id = ? AND r.status = 'attending'
     ORDER BY r.created_at ASC`,
    [eventId]
  );
}

async function deleteEvent(id) {
  const res = await execute('DELETE FROM events WHERE id = ?', [id]);
  return res.changes > 0;
}

module.exports = {
  createEvent,
  findById,
  listEvents,
  rsvpEvent,
  listAttendees,
  deleteEvent
};
