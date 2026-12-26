const { queryOne, queryAll, execute, runTransaction } = require('../config/db');

async function formatPoll(row, currentUserId = null) {
  if (!row) return null;
  const options = await queryAll(
    `SELECT o.id, o.option_text, o.sort_order,
            (SELECT COUNT(*) FROM poll_votes v WHERE v.option_id = o.id) AS votes
     FROM poll_options o
     WHERE o.poll_id = ?
     ORDER BY o.sort_order ASC, o.id ASC`,
    [row.id]
  );

  const totalVotes = options.reduce((sum, opt) => sum + Number(opt.votes || 0), 0);
  let userVotedOptionId = null;
  if (currentUserId) {
    const vote = await queryOne(
      'SELECT option_id FROM poll_votes WHERE poll_id = ? AND user_id = ?',
      [row.id, currentUserId]
    );
    userVotedOptionId = vote ? vote.option_id : null;
  }

  return {
    id: row.id,
    question: row.question,
    description: row.description || '',
    category: row.category || 'Campus Feedback',
    closesAt: row.closes_at || null,
    isActive: Boolean(row.is_active),
    createdByName: row.created_by_name || 'Campus Admin',
    createdAt: row.created_at,
    totalVotes,
    userVotedOptionId,
    options: options.map((opt) => ({
      id: opt.id,
      text: opt.option_text,
      votes: Number(opt.votes || 0),
      percentage: totalVotes > 0 ? Math.round((Number(opt.votes || 0) / totalVotes) * 100) : 0
    }))
  };
}

async function createPoll({ question, description = '', category = 'Campus Feedback', closesAt = null, options = [], createdBy }) {
  return runTransaction(async () => {
    const res = await execute(
      `INSERT INTO polls (question, description, category, closes_at, created_by)
       VALUES (?, ?, ?, ?, ?)`,
      [question.trim(), description.trim(), category.trim(), closesAt || null, createdBy]
    );
    const pollId = res.lastInsertRowid;
    for (const [idx, opt] of options.entries()) {
      await execute(
        `INSERT INTO poll_options (poll_id, option_text, sort_order) VALUES (?, ?, ?)`,
        [pollId, opt.trim(), idx]
      );
    }
    return await findById(pollId, createdBy);
  });
}

async function findById(id, currentUserId = null) {
  const row = await queryOne(
    `SELECT p.*, u.full_name AS created_by_name
     FROM polls p
     LEFT JOIN users u ON u.id = p.created_by
     WHERE p.id = ?`,
    [id]
  );
  return formatPoll(row, currentUserId);
}

async function listPolls({ activeOnly = false, page = 1, limit = 12, currentUserId = null } = {}) {
  const whereClause = activeOnly ? 'WHERE p.is_active = 1' : '';
  const countRow = await queryOne(`SELECT COUNT(*) AS total FROM polls p ${whereClause}`);
  const total = countRow ? countRow.total : 0;
  const offset = (page - 1) * limit;

  const rows = await queryAll(
    `SELECT p.*, u.full_name AS created_by_name
     FROM polls p
     LEFT JOIN users u ON u.id = p.created_by
     ${whereClause}
     ORDER BY p.is_active DESC, p.created_at DESC, p.id DESC
     LIMIT ? OFFSET ?`,
    [limit, offset]
  );

  return {
    items: await Promise.all(rows.map((row) => formatPoll(row, currentUserId))),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    }
  };
}

async function castVote({ pollId, optionId, userId }) {
  const option = await queryOne(
    'SELECT id FROM poll_options WHERE id = ? AND poll_id = ?',
    [optionId, pollId]
  );
  if (!option) {
    return { error: 'INVALID_OPTION' };
  }
  return runTransaction(async () => {
    const existing = await queryOne(
      'SELECT id, option_id FROM poll_votes WHERE poll_id = ? AND user_id = ?',
      [pollId, userId]
    );
    if (existing) {
      if (Number(existing.option_id) === Number(optionId)) {
        return { poll: await findById(pollId, userId), change: 'unchanged' };
      }
      await execute('UPDATE poll_votes SET option_id = ? WHERE id = ?', [optionId, existing.id]);
      return { poll: await findById(pollId, userId), change: 'updated' };
    }

    await execute(
      'INSERT INTO poll_votes (poll_id, option_id, user_id) VALUES (?, ?, ?)',
      [pollId, optionId, userId]
    );
    return { poll: await findById(pollId, userId), change: 'recorded' };
  });
}

async function togglePollActive(pollId, isActive) {
  await execute('UPDATE polls SET is_active = ? WHERE id = ?', [isActive ? 1 : 0, pollId]);
  return await findById(pollId);
}

async function deletePoll(pollId) {
  const res = await execute('DELETE FROM polls WHERE id = ?', [pollId]);
  return res.changes > 0;
}

module.exports = {
  createPoll,
  findById,
  listPolls,
  castVote,
  togglePollActive,
  deletePoll
};
