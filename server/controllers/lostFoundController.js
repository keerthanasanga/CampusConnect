const { wrapHandlers } = require('../middleware/asyncHandler');
const lostFoundModel = require('../models/lostFoundModel');
const { AppError } = require('../middleware/errorHandler');

async function listItems(req, res, next) {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 12));
    const result = await lostFoundModel.listItems({
      itemType: req.query.itemType || '',
      status: req.query.status || '',
      category: req.query.category || '',
      search: req.query.search || '',
      page,
      limit
    });
    result.items = result.items.map((item) => {
      const mayViewDetails = req.user
        && (req.user.role === 'faculty' || Number(req.user.id) === Number(item.posterId));
      return mayViewDetails
        ? item
        : { id: item.id, itemType: item.itemType, title: item.title };
    });
    return res.json({ success: true, data: result });
  } catch (err) {
    return next(err);
  }
}

async function listReviewItems(_req, res, next) {
  try {
    const result = await lostFoundModel.listItems({ limit: 50 });
    return res.json({ success: true, data: result });
  } catch (err) {
    return next(err);
  }
}

async function findMatches(req, res, next) {
  try {
    const itemId = Number(req.params.id);
    const lostItem = await lostFoundModel.findById(itemId);
    if (!lostItem) {
      return next(new AppError('Item not found', 404, 'ITEM_NOT_FOUND'));
    }
    if (lostItem.itemType !== 'lost') {
      return next(new AppError('Matches can only be requested for a lost-item report', 400, 'NOT_A_LOST_ITEM'));
    }
    if (req.user.role !== 'faculty' && Number(lostItem.posterId) !== Number(req.user.id)) {
      return next(new AppError('Only the report owner or faculty can view match details', 403, 'FORBIDDEN'));
    }

    const matches = await lostFoundModel.findFoundMatches(itemId);
    const candidates = req.user.role === 'faculty'
      ? matches
      : matches.filter(({ item }) => Number(item.posterId) !== Number(req.user.id));
    const visibleMatches = req.user.role === 'faculty'
      ? candidates
      : candidates.map(({ item }) => ({
        item: { id: item.id, itemType: item.itemType, title: item.title }
      }));
    return res.json({ success: true, data: { lostItem, matches: visibleMatches } });
  } catch (err) {
    return next(err);
  }
}

async function createItem(req, res, next) {
  try {
    const { itemType, title, category, description, location, itemDate } = req.body;
    const photoPath = req.file ? `/uploads/${req.file.filename}` : null;
    const item = await lostFoundModel.createItem({
      itemType,
      title,
      category,
      description,
      location,
      itemDate,
      photoPath,
      posterId: req.user.id
    });
    return res.status(201).json({
      success: true,
      message: 'Item posted to Lost & Found board',
      data: { item }
    });
  } catch (err) {
    return next(err);
  }
}

async function markReturned(req, res, next) {
  try {
    const id = Number(req.params.id);
    const existing = await lostFoundModel.findById(id);
    if (!existing) {
      return next(new AppError('Item not found', 404, 'ITEM_NOT_FOUND'));
    }
    if (Number(existing.posterId) !== Number(req.user.id) && req.user.role !== 'faculty') {
      return next(new AppError('Only the item poster or faculty can mark this item as returned', 403, 'FORBIDDEN'));
    }
    const updated = await lostFoundModel.markReturned(id);
    return res.json({
      success: true,
      message: 'Item marked as returned',
      data: { item: updated }
    });
  } catch (err) {
    return next(err);
  }
}

async function sendContactRequest(req, res, next) {
  try {
    const itemId = Number(req.params.id);
    const existing = await lostFoundModel.findById(itemId);
    if (!existing) {
      return next(new AppError('Item not found', 404, 'ITEM_NOT_FOUND'));
    }
    if (existing.itemType !== 'found') {
      return next(new AppError('Contact requests can only be sent for found items', 400, 'NOT_A_FOUND_ITEM'));
    }
    if (existing.status === 'returned') {
      return next(new AppError('This item has already been marked as returned', 400, 'ITEM_RETURNED'));
    }
    if (Number(existing.posterId) === Number(req.user.id)) {
      return next(new AppError('You cannot contact yourself about your own post', 403, 'FORBIDDEN'));
    }

    const contact = await lostFoundModel.createContactRequest({
      itemId,
      senderId: req.user.id,
      message: req.body.message
    });

    return res.status(201).json({
      success: true,
      message: 'Your message has been sent to the item poster.',
      data: { contact }
    });
  } catch (err) {
    return next(err);
  }
}

async function listContactRequests(req, res, next) {
  try {
    const itemId = Number(req.params.id);
    const existing = await lostFoundModel.findById(itemId);
    if (!existing) {
      return next(new AppError('Item not found', 404, 'ITEM_NOT_FOUND'));
    }
    if (Number(existing.posterId) !== Number(req.user.id)) {
      return next(new AppError('Only the item poster can view its chats', 403, 'FORBIDDEN'));
    }
    const contacts = await lostFoundModel.listContactRequests(itemId);
    return res.json({
      success: true,
      data: { item: existing, contacts }
    });
  } catch (err) {
    return next(err);
  }
}

async function listConversations(req, res, next) {
  try {
    const conversations = await lostFoundModel.listConversations(req.user.id);
    return res.json({ success: true, data: { conversations } });
  } catch (err) {
    return next(err);
  }
}

async function listConversationMessages(req, res, next) {
  try {
    const thread = await lostFoundModel.findContactRequest(Number(req.params.id));
    if (!thread) {
      return next(new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND'));
    }
    if (Number(thread.sender_id) !== Number(req.user.id) && Number(thread.poster_id) !== Number(req.user.id)) {
      return next(new AppError('Only conversation participants can view these messages', 403, 'FORBIDDEN'));
    }
    const messages = await lostFoundModel.listConversationMessages(thread.id);
    return res.json({
      success: true,
      data: { conversation: thread, messages }
    });
  } catch (err) {
    return next(err);
  }
}

async function sendConversationMessage(req, res, next) {
  try {
    const thread = await lostFoundModel.findContactRequest(Number(req.params.id));
    if (!thread) {
      return next(new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND'));
    }
    if (Number(thread.sender_id) !== Number(req.user.id) && Number(thread.poster_id) !== Number(req.user.id)) {
      return next(new AppError('Only conversation participants can reply', 403, 'FORBIDDEN'));
    }
    const message = await lostFoundModel.createConversationMessage({
      contactId: thread.id,
      senderId: req.user.id,
      message: req.body.message
    });
    return res.status(201).json({
      success: true,
      message: 'Message sent.',
      data: { message }
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = wrapHandlers({
  listItems,
  listReviewItems,
  findMatches,
  createItem,
  markReturned,
  sendContactRequest,
  listContactRequests,
  listConversations,
  listConversationMessages,
  sendConversationMessage
});
