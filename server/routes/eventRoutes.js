const express = require('express');
const { body } = require('express-validator');
const eventController = require('../controllers/eventController');
const { authenticate, optionalAuth, authorize } = require('../middleware/auth');
const { upload } = require('../middleware/upload');
const { validateRequest } = require('../middleware/validate');

const router = express.Router();

router.get('/', optionalAuth, eventController.listEvents);
router.get('/:id', optionalAuth, eventController.getEventById);

router.post(
  '/',
  authenticate,
  authorize('admin'),
  upload.single('banner'),
  [
    body('title').trim().isLength({ min: 3, max: 140 }).withMessage('Event title is required'),
    body('description').trim().isLength({ min: 10, max: 2000 }).withMessage('Event description must be at least 10 characters'),
    body('eventDate').notEmpty().withMessage('Event date and time are required'),
    body('venue').trim().notEmpty().withMessage('Venue is required')
  ],
  validateRequest,
  eventController.createEvent
);

router.post(
  '/:id/rsvp',
  authenticate,
  [
    body('status').optional().isIn(['attending', 'cancelled']),
    body('note').optional().trim().isLength({ max: 200 })
  ],
  validateRequest,
  eventController.rsvpEvent
);

router.get('/:id/attendees', authenticate, authorize('admin'), eventController.listAttendees);
router.delete('/:id', authenticate, authorize('admin'), eventController.deleteEvent);

module.exports = router;
