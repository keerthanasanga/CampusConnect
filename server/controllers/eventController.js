const { wrapHandlers } = require('../middleware/asyncHandler');
const eventModel = require('../models/eventModel');
const { AppError } = require('../middleware/errorHandler');

async function listEvents(req, res, next) {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 12));
    const result = await eventModel.listEvents({
      search: req.query.search || '',
      category: req.query.category || '',
      upcomingOnly: req.query.upcomingOnly === 'true',
      page,
      limit,
      currentUserId: req.user ? req.user.id : null
    });
    return res.json({ success: true, data: result });
  } catch (err) {
    return next(err);
  }
}

async function getEventById(req, res, next) {
  try {
    const event = await eventModel.findById(Number(req.params.id), req.user ? req.user.id : null);
    if (!event) {
      return next(new AppError('Event not found', 404, 'EVENT_NOT_FOUND'));
    }
    return res.json({ success: true, data: { event } });
  } catch (err) {
    return next(err);
  }
}

async function createEvent(req, res, next) {
  try {
    const { title, description, eventDate, venue, category, maxCapacity } = req.body;
    const bannerPath = req.file ? `/uploads/${req.file.filename}` : null;
    const event = await eventModel.createEvent({
      title,
      description,
      eventDate,
      venue,
      category: category || 'Campus Life',
      bannerPath,
      maxCapacity: maxCapacity ? Number(maxCapacity) : 0,
      organizerId: req.user.id
    });
    return res.status(201).json({
      success: true,
      message: 'Event created successfully',
      data: { event }
    });
  } catch (err) {
    return next(err);
  }
}

async function rsvpEvent(req, res, next) {
  try {
    const eventId = Number(req.params.id);
    const existing = await eventModel.findById(eventId, req.user.id);
    if (!existing) {
      return next(new AppError('Event not found', 404, 'EVENT_NOT_FOUND'));
    }

    const status = req.body.status === 'cancelled' ? 'cancelled' : 'attending';
    if (status === 'attending' && existing.maxCapacity > 0 && !existing.isRegistered && existing.attendeeCount >= existing.maxCapacity) {
      return next(new AppError('This event has reached full capacity', 400, 'EVENT_FULL'));
    }

    const updated = await eventModel.rsvpEvent(eventId, req.user.id, {
      status,
      note: req.body.note || ''
    });

    return res.json({
      success: true,
      message: status === 'attending' ? 'RSVP confirmed! See you there.' : 'RSVP cancelled.',
      data: { event: updated }
    });
  } catch (err) {
    return next(err);
  }
}

async function listAttendees(req, res, next) {
  try {
    const eventId = Number(req.params.id);
    const existing = await eventModel.findById(eventId);
    if (!existing) {
      return next(new AppError('Event not found', 404, 'EVENT_NOT_FOUND'));
    }
    const attendees = await eventModel.listAttendees(eventId);
    return res.json({
      success: true,
      data: { event: existing, attendees }
    });
  } catch (err) {
    return next(err);
  }
}

async function deleteEvent(req, res, next) {
  try {
    const deleted = await eventModel.deleteEvent(Number(req.params.id));
    if (!deleted) {
      return next(new AppError('Event not found', 404, 'EVENT_NOT_FOUND'));
    }
    return res.json({ success: true, message: 'Event deleted' });
  } catch (err) {
    return next(err);
  }
}

module.exports = wrapHandlers({
  listEvents,
  getEventById,
  createEvent,
  rsvpEvent,
  listAttendees,
  deleteEvent
});
