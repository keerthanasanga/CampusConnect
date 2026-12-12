const { wrapHandlers } = require('../middleware/asyncHandler');
const noticeModel = require('../models/noticeModel');
const { AppError } = require('../middleware/errorHandler');

async function listNotices(req, res, next) {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 12));
    const result = await noticeModel.listNotices({
      category: req.query.category || '',
      search: req.query.search || '',
      pinnedOnly: req.query.pinnedOnly === 'true',
      page,
      limit
    });
    return res.json({ success: true, data: result });
  } catch (err) {
    return next(err);
  }
}

async function getNoticeById(req, res, next) {
  try {
    const notice = await noticeModel.findById(Number(req.params.id));
    if (!notice) {
      return next(new AppError('Notice not found', 404, 'NOTICE_NOT_FOUND'));
    }
    return res.json({ success: true, data: { notice } });
  } catch (err) {
    return next(err);
  }
}

async function createNotice(req, res, next) {
  try {
    const { title, category, content, departmentId } = req.body;
    const isPinned = req.body.isPinned === true || req.body.isPinned === 'true' || req.body.isPinned === '1';
    const attachmentPath = req.file ? `/uploads/${req.file.filename}` : null;
    const attachmentName = req.file ? req.file.originalname : null;

    const notice = await noticeModel.createNotice({
      title,
      category,
      content,
      attachmentPath,
      attachmentName,
      isPinned: req.user.role === 'admin' ? isPinned : false,
      authorId: req.user.id,
      departmentId: departmentId ? Number(departmentId) : req.user.department_id
    });

    return res.status(201).json({
      success: true,
      message: 'Notice published successfully',
      data: { notice }
    });
  } catch (err) {
    return next(err);
  }
}

async function updateNotice(req, res, next) {
  try {
    const id = Number(req.params.id);
    const existing = await noticeModel.findById(id);
    if (!existing) {
      return next(new AppError('Notice not found', 404, 'NOTICE_NOT_FOUND'));
    }
    if (req.user.role !== 'admin' && existing.authorId !== req.user.id) {
      return next(new AppError('You can only edit notices you posted', 403, 'FORBIDDEN'));
    }

    const { title, category, content, isPinned } = req.body;
    const updated = await noticeModel.updateNotice(id, {
      title,
      category,
      content,
      isPinned: req.user.role === 'admin' ? isPinned : undefined
    });
    return res.json({
      success: true,
      message: 'Notice updated',
      data: { notice: updated }
    });
  } catch (err) {
    return next(err);
  }
}

async function deleteNotice(req, res, next) {
  try {
    const id = Number(req.params.id);
    const existing = await noticeModel.findById(id);
    if (!existing) {
      return next(new AppError('Notice not found', 404, 'NOTICE_NOT_FOUND'));
    }
    if (req.user.role !== 'admin' && existing.authorId !== req.user.id) {
      return next(new AppError('You can only delete notices you posted', 403, 'FORBIDDEN'));
    }
    await noticeModel.deleteNotice(id);
    return res.json({ success: true, message: 'Notice deleted' });
  } catch (err) {
    return next(err);
  }
}

module.exports = wrapHandlers({
  listNotices,
  getNoticeById,
  createNotice,
  updateNotice,
  deleteNotice
});
