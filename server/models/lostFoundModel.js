const { queryOne, queryAll, execute } = require('../config/db');

function formatItem(row) {
  if (!row) return null;
  return {
    id: row.id,
    itemType: row.item_type,
    title: row.title,
    category: row.category,
    description: row.description,
    location: row.location,
    itemDate: row.item_date,
    photoUrl: row.photo_path || null,
    status: row.status,
    posterId: row.poster_id,
    posterName: row.poster_name,
    posterRollNumber: row.poster_roll_number || null,
    contactCount: row.contact_count || 0,
    returnedAt: row.returned_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

async function createItem({
  itemType,
  title,
  category,
  description,
  location,
  itemDate,
  photoPath = null,
  posterId
}) {
  const res = await execute(
    `INSERT INTO lost_found_items (item_type, title, category, description, location, item_date, photo_path, poster_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      itemType,
      title.trim(),
      category.trim(),
      description.trim(),
      location.trim(),
      itemDate,
      photoPath,
      posterId
    ]
  );
  return await findById(res.lastInsertRowid);
}

async function findById(id) {
  const row = await queryOne(
    `SELECT l.*, u.full_name AS poster_name, u.roll_number AS poster_roll_number,
            (SELECT COUNT(*) FROM lost_found_contacts c WHERE c.item_id = l.id) AS contact_count
     FROM lost_found_items l
     JOIN users u ON u.id = l.poster_id
     WHERE l.id = ?`,
    [id]
  );
  return formatItem(row);
}

async function listItems({ itemType = '', status = '', category = '', search = '', page = 1, limit = 12 } = {}) {
  const conditions = [];
  const params = [];

  if (itemType) {
    conditions.push('l.item_type = ?');
    params.push(itemType);
  }
  if (status) {
    conditions.push('l.status = ?');
    params.push(status);
  }
  if (category) {
    conditions.push('LOWER(l.category) = LOWER(?)');
    params.push(category.trim());
  }
  if (search) {
    conditions.push('l.title LIKE ?');
    const q = `%${search.trim()}%`;
    params.push(q);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const countRow = await queryOne(`SELECT COUNT(*) AS total FROM lost_found_items l ${whereClause}`, params);
  const total = countRow ? countRow.total : 0;
  const offset = (page - 1) * limit;

  const rows = await queryAll(
    `SELECT l.*, u.full_name AS poster_name, u.roll_number AS poster_roll_number,
            (SELECT COUNT(*) FROM lost_found_contacts c WHERE c.item_id = l.id) AS contact_count
     FROM lost_found_items l
     JOIN users u ON u.id = l.poster_id
     ${whereClause}
     ORDER BY CASE l.status WHEN 'open' THEN 1 ELSE 2 END, l.created_at DESC, l.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  return {
    items: rows.map(formatItem),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    }
  };
}

async function findFoundMatches(lostItemId) {
  const lostItem = await findById(lostItemId);
  if (!lostItem || lostItem.itemType !== 'lost') return null;

  const stopWords = new Set(['and', 'are', 'for', 'has', 'have', 'its', 'the', 'this', 'was', 'with', 'you']);
  const terms = [...new Set(`${lostItem.title} ${lostItem.description}`
    .toLowerCase()
    .match(/[a-z0-9]{3,}/g) || [])]
    .filter((term) => !stopWords.has(term))
    .slice(0, 15);
  if (!terms.length) return [];

  const termConditions = terms.map(() => '(LOWER(l.title) LIKE ? OR LOWER(l.category) LIKE ? OR LOWER(l.description) LIKE ? OR LOWER(l.location) LIKE ?)');
  const params = terms.flatMap((term) => {
    const keyword = `%${term}%`;
    return [keyword, keyword, keyword, keyword];
  });
  const rows = await queryAll(
    `SELECT l.*, u.full_name AS poster_name, u.roll_number AS poster_roll_number,
            (SELECT COUNT(*) FROM lost_found_contacts c WHERE c.item_id = l.id) AS contact_count
     FROM lost_found_items l
     JOIN users u ON u.id = l.poster_id
     WHERE l.item_type = 'found' AND l.status = 'open'
       AND (${termConditions.join(' OR ')})
     ORDER BY l.created_at DESC, l.id DESC
     LIMIT 100`,
    params
  );

  return rows
    .map((row) => {
      const item = formatItem(row);
      const searchableText = `${item.title} ${item.category} ${item.description} ${item.location}`.toLowerCase();
      const matchingKeywords = terms.filter((term) => searchableText.includes(term));
      return { item, matchingKeywords };
    })
    .filter((match) => match.matchingKeywords.length > 0)
    .sort((a, b) => b.matchingKeywords.length - a.matchingKeywords.length);
}

async function markReturned(id) {
  await execute(
    `UPDATE lost_found_items
     SET status = 'returned', returned_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [id]
  );
  return await findById(id);
}

async function createContactRequest({ itemId, senderId, message }) {
  const existing = await queryOne(
    `SELECT id FROM lost_found_contacts
     WHERE item_id = ? AND sender_id = ?
     ORDER BY id ASC
     LIMIT 1`,
    [itemId, senderId]
  );
  if (existing) {
    await createConversationMessage({ contactId: existing.id, senderId, message });
    return await findContactRequest(existing.id);
  }

  const res = await execute(
    `INSERT INTO lost_found_contacts (item_id, sender_id, message, contact_info)
     VALUES (?, ?, ?, ?)`,
    [itemId, senderId, message.trim(), '']
  );
  return await findContactRequest(res.lastInsertRowid);
}

async function listContactRequests(itemId) {
  return await queryAll(
    `SELECT c.id, c.item_id, c.created_at, u.full_name AS sender_name,
            u.roll_number AS sender_roll_number, l.title AS item_title,
            COALESCE((SELECT message FROM lost_found_messages m WHERE m.contact_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1), c.message) AS latest_message,
            COALESCE((SELECT created_at FROM lost_found_messages m WHERE m.contact_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1), c.created_at) AS latest_message_at
     FROM lost_found_contacts c
     JOIN users u ON u.id = c.sender_id
     JOIN lost_found_items l ON l.id = c.item_id
     WHERE c.item_id = ?
     ORDER BY c.created_at DESC`,
    [itemId]
  );
}

async function findContactRequest(id) {
  return await queryOne(
    `SELECT c.id, c.item_id, c.sender_id, c.message, c.created_at,
            l.poster_id, l.title AS item_title, l.item_type, l.status,
            sender.full_name AS sender_name, poster.full_name AS poster_name
     FROM lost_found_contacts c
     JOIN lost_found_items l ON l.id = c.item_id
     JOIN users sender ON sender.id = c.sender_id
     JOIN users poster ON poster.id = l.poster_id
     WHERE c.id = ?`,
    [id]
  );
}

async function listConversations(userId) {
  return await queryAll(
    `SELECT c.id, c.item_id, l.title AS item_title, c.created_at,
            CASE WHEN c.sender_id = ? THEN poster.full_name ELSE sender.full_name END AS other_person,
            CASE WHEN EXISTS (SELECT 1 FROM lost_found_messages m WHERE m.contact_id = c.id)
              THEN (SELECT m.message FROM lost_found_messages m WHERE m.contact_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1)
              ELSE c.message
            END AS latest_message,
            COALESCE((SELECT MAX(m.created_at) FROM lost_found_messages m WHERE m.contact_id = c.id), c.created_at) AS latest_message_at
     FROM lost_found_contacts c
     JOIN lost_found_items l ON l.id = c.item_id
     JOIN users sender ON sender.id = c.sender_id
     JOIN users poster ON poster.id = l.poster_id
     WHERE c.sender_id = ? OR l.poster_id = ?
     ORDER BY latest_message_at DESC, c.id DESC`,
    [userId, userId, userId]
  );
}

async function listConversationMessages(contactId) {
  const thread = await findContactRequest(contactId);
  if (!thread) return null;

  const replies = await queryAll(
    `SELECT m.id, m.sender_id, m.message, m.created_at, u.full_name AS sender_name
     FROM lost_found_messages m
     JOIN users u ON u.id = m.sender_id
     WHERE m.contact_id = ?
     ORDER BY m.created_at ASC, m.id ASC`,
    [contactId]
  );
  return [
    {
      id: `initial-${thread.id}`,
      sender_id: thread.sender_id,
      sender_name: thread.sender_name,
      message: thread.message,
      created_at: thread.created_at
    },
    ...replies
  ];
}

async function createConversationMessage({ contactId, senderId, message }) {
  const result = await execute(
    `INSERT INTO lost_found_messages (contact_id, sender_id, message)
     VALUES (?, ?, ?)`,
    [contactId, senderId, message.trim()]
  );
  return await queryOne(
    `SELECT m.id, m.sender_id, m.message, m.created_at, u.full_name AS sender_name
     FROM lost_found_messages m
     JOIN users u ON u.id = m.sender_id
     WHERE m.id = ?`,
    [result.lastInsertRowid]
  );
}

module.exports = {
  createItem,
  findById,
  listItems,
  findFoundMatches,
  markReturned,
  createContactRequest,
  listContactRequests,
  findContactRequest,
  listConversations,
  listConversationMessages,
  createConversationMessage
};
