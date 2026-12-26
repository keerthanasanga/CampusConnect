const { wrapHandlers } = require('../middleware/asyncHandler');
const env = require('../config/env');
const { queryOne } = require('../config/db');
const departmentModel = require('../models/departmentModel');
const categoryModel = require('../models/categoryModel');
const complaintModel = require('../models/complaintModel');
const noticeModel = require('../models/noticeModel');
const eventModel = require('../models/eventModel');

async function getPublicOverview(_req, res) {
  const complaintStats = await complaintModel.getComplaintStats();
  const userCounts = await queryOne(`
    SELECT
      (SELECT COUNT(*) FROM users WHERE is_active = 1) AS total_users,
      (SELECT COUNT(*) FROM users WHERE role = 'student' AND is_active = 1) AS total_students,
      (SELECT COUNT(*) FROM departments) AS total_departments,
      (SELECT COUNT(*) FROM notices) AS total_notices,
      (SELECT COUNT(*) FROM events) AS total_events,
      (SELECT COUNT(*) FROM lost_found_items WHERE status = 'returned') AS items_returned
  `);

  const pinnedNotices = (await noticeModel.listNotices({ pinnedOnly: true, page: 1, limit: 4 })).items;
  const upcomingEvents = (await eventModel.listEvents({ upcomingOnly: true, page: 1, limit: 3 })).items;
  const departments = await departmentModel.listDepartments();
  const categories = await categoryModel.listCategories({ activeOnly: true });

  return res.json({
    success: true,
    data: {
      collegeName: env.collegeName,
      stats: {
        complaintsResolved: complaintStats.resolved,
        complaintsTotal: complaintStats.total,
        activeStudents: userCounts ? userCounts.total_students : 0,
        departmentsCount: userCounts ? userCounts.total_departments : 0,
        itemsReturned: userCounts ? userCounts.items_returned : 0,
        eventsCount: userCounts ? userCounts.total_events : 0
      },
      pinnedNotices,
      upcomingEvents,
      departments,
      categories
    }
  });
}

async function getPublicDepartments(_req, res) {
  const departments = await departmentModel.listDepartments();
  return res.json({ success: true, data: { departments } });
}

module.exports = wrapHandlers({ getPublicOverview, getPublicDepartments });
