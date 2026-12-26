const { wrapHandlers } = require('../middleware/asyncHandler');
const pollModel = require('../models/pollModel');
const { AppError } = require('../middleware/errorHandler');

async function listPolls(req, res, next) {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 12));
    const result = await pollModel.listPolls({
      activeOnly: req.query.activeOnly === 'true',
      page,
      limit,
      currentUserId: req.user ? req.user.id : null
    });
    return res.json({ success: true, data: result });
  } catch (err) {
    return next(err);
  }
}

async function createPoll(req, res, next) {
  try {
    const { question, description, category, closesAt, options } = req.body;
    const cleanOptions = (Array.isArray(options) ? options : [])
      .map((o) => String(o || '').trim())
      .filter(Boolean);

    if (cleanOptions.length < 2) {
      return next(new AppError('A poll must have at least 2 non-empty options', 400, 'VALIDATION_ERROR'));
    }

    const poll = await pollModel.createPoll({
      question,
      description: description || '',
      category: category || 'Campus Feedback',
      closesAt: closesAt || null,
      options: cleanOptions,
      createdBy: req.user.id
    });

    return res.status(201).json({
      success: true,
      message: 'Poll created successfully',
      data: { poll }
    });
  } catch (err) {
    return next(err);
  }
}

async function votePoll(req, res, next) {
  try {
    const pollId = Number(req.params.id);
    const optionId = Number(req.body.optionId);
    const existing = await pollModel.findById(pollId, req.user.id);

    if (!existing) {
      return next(new AppError('Poll not found', 404, 'POLL_NOT_FOUND'));
    }
    if (!existing.isActive) {
      return next(new AppError('This poll is closed', 400, 'POLL_CLOSED'));
    }
    if (existing.closesAt && new Date(existing.closesAt) < new Date()) {
      return next(new AppError('This poll deadline has passed', 400, 'POLL_CLOSED'));
    }

    const outcome = await pollModel.castVote({
      pollId,
      optionId,
      userId: req.user.id
    });

    if (outcome.error === 'INVALID_OPTION') {
      return next(new AppError('Selected option does not belong to this poll', 400, 'INVALID_OPTION'));
    }
    return res.json({
      success: true,
      message: outcome.change === 'updated'
        ? 'Your vote has been updated'
        : outcome.change === 'unchanged'
          ? 'Your selection is already recorded'
          : 'Your vote has been recorded',
      data: { poll: outcome.poll }
    });
  } catch (err) {
    return next(err);
  }
}

async function togglePoll(req, res, next) {
  try {
    const pollId = Number(req.params.id);
    const existing = await pollModel.findById(pollId);
    if (!existing) {
      return next(new AppError('Poll not found', 404, 'POLL_NOT_FOUND'));
    }
    const updated = await pollModel.togglePollActive(pollId, !existing.isActive);
    return res.json({
      success: true,
      message: updated.isActive ? 'Poll reopened' : 'Poll closed',
      data: { poll: updated }
    });
  } catch (err) {
    return next(err);
  }
}

async function deletePoll(req, res, next) {
  try {
    const deleted = await pollModel.deletePoll(Number(req.params.id));
    if (!deleted) {
      return next(new AppError('Poll not found', 404, 'POLL_NOT_FOUND'));
    }
    return res.json({ success: true, message: 'Poll deleted' });
  } catch (err) {
    return next(err);
  }
}

module.exports = wrapHandlers({
  listPolls,
  createPoll,
  votePoll,
  togglePoll,
  deletePoll
});
