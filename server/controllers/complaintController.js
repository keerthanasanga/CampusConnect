const { wrapHandlers } = require('../middleware/asyncHandler');
const complaintModel = require('../models/complaintModel');
const categoryModel = require('../models/categoryModel');
const departmentModel = require('../models/departmentModel');
const { AppError } = require('../middleware/errorHandler');
const { sendComplaintStatusEmail } = require('../utils/mailer');
const { toCsv } = require('../utils/csvExport');
const { runEscalationCheck } = require('../jobs/escalationJob');

async function submitComplaint(req, res, next) {
  try {
    const { topic, urgency, description } = req.body;
    const isAnonymous = req.body.isAnonymous === true || req.body.isAnonymous === 'true' || req.body.isAnonymous === '1';

    const matchedCategory = await categoryModel.findByName(topic);
    const assignedDepartmentId = matchedCategory ? matchedCategory.default_department_id : null;

    const attachmentPath = req.file ? `/uploads/${req.file.filename}` : null;
    const attachmentName = req.file ? req.file.originalname : null;

    const complaint = await complaintModel.createComplaint({
      topic,
      urgency,
      description,
      attachmentPath,
      attachmentName,
      isAnonymous,
      authorId: isAnonymous ? null : req.user.id,
      assignedDepartmentId
    });

    return res.status(201).json({
      success: true,
      message: `Complaint submitted! Save your tracking ID: ${complaint.trackingId}`,
      data: { complaint }
    });
  } catch (err) {
    return next(err);
  }
}

async function trackComplaint(req, res, next) {
  try {
    const { trackingId } = req.params;
    const complaint = await complaintModel.findByTrackingId(trackingId);
    if (!complaint) {
      return next(new AppError(`No complaint found with tracking ID "${trackingId}"`, 404, 'COMPLAINT_NOT_FOUND'));
    }

    const timeline = await complaintModel.getTimeline(complaint.id, { includeInternal: false });
    // Public tracking never exposes author info
    const publicComplaint = {
      ...complaint,
      author: null
    };

    return res.json({
      success: true,
      data: {
        complaint: publicComplaint,
        timeline
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function listComplaints(req, res, next) {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 12));

    const filters = {
      status: req.query.status || '',
      topic: req.query.topic || '',
      urgency: req.query.urgency || '',
      search: req.query.search || '',
      fromDate: req.query.fromDate || '',
      toDate: req.query.toDate || '',
      escalatedOnly: req.query.escalatedOnly === 'true'
    };

    if (req.user.role === 'student') {
      filters.authorId = req.user.id;
    } else if (req.user.role === 'faculty') {
      if (!req.user.department_id) {
        return res.json({
          success: true,
          data: {
            items: [],
            pagination: { page, limit, total: 0, totalPages: 1 }
          }
        });
      }
      filters.departmentId = req.user.department_id;
    } else if (req.user.role === 'admin' && req.query.departmentId) {
      filters.departmentId = req.query.departmentId;
    }

    const result = await complaintModel.listComplaints(filters, { page, limit });
    return res.json({
      success: true,
      data: result
    });
  } catch (err) {
    return next(err);
  }
}

async function getComplaintById(req, res, next) {
  try {
    const complaint = await complaintModel.findById(Number(req.params.id));
    if (!complaint) {
      return next(new AppError('Complaint not found', 404, 'COMPLAINT_NOT_FOUND'));
    }

    const isOwner = !complaint.isAnonymous && complaint.author && complaint.author.id === req.user.id;
    const isAssignedFaculty = req.user.role === 'faculty' && req.user.department_id && complaint.assignedDepartmentId === req.user.department_id;
    const isAdmin = req.user.role === 'admin';

    if (!isOwner && !isAssignedFaculty && !isAdmin) {
      return next(new AppError('You do not have access to this complaint', 403, 'FORBIDDEN'));
    }

    const includeInternal = isAdmin || isAssignedFaculty;
    const timeline = await complaintModel.getTimeline(complaint.id, { includeInternal });

    return res.json({
      success: true,
      data: { complaint, timeline }
    });
  } catch (err) {
    return next(err);
  }
}

async function assignComplaint(req, res, next) {
  try {
    const complaintId = Number(req.params.id);
    const { departmentId, facultyId, comment } = req.body;

    const dept = await departmentModel.findById(Number(departmentId));
    if (!dept) {
      return next(new AppError('Target department not found', 404, 'DEPARTMENT_NOT_FOUND'));
    }

    const updated = await complaintModel.assignComplaint(complaintId, {
      departmentId: Number(departmentId),
      facultyId: facultyId ? Number(facultyId) : null,
      actor: req.user,
      comment: comment || ''
    });

    if (!updated) {
      return next(new AppError('Complaint not found', 404, 'COMPLAINT_NOT_FOUND'));
    }

    const authorContact = await complaintModel.getRawAuthorEmail(complaintId);
    if (authorContact) {
      await sendComplaintStatusEmail({
        to: authorContact.email,
        studentName: authorContact.fullName,
        trackingId: updated.trackingId,
        topic: updated.topic,
        status: updated.status,
        comment: comment || `Assigned to ${dept.name}.`
      });
    }

    return res.json({
      success: true,
      message: `Complaint ${updated.trackingId} assigned to ${dept.name}`,
      data: { complaint: updated }
    });
  } catch (err) {
    return next(err);
  }
}

async function updateComplaintStatus(req, res, next) {
  try {
    const complaintId = Number(req.params.id);
    const existing = await complaintModel.findById(complaintId);
    if (!existing) {
      return next(new AppError('Complaint not found', 404, 'COMPLAINT_NOT_FOUND'));
    }

    if (req.user.role === 'faculty') {
      if (!req.user.department_id || existing.assignedDepartmentId !== req.user.department_id) {
        return next(new AppError('You can only update complaints assigned to your department', 403, 'FORBIDDEN'));
      }
    }

    const { status, comment, expectedResolutionDate, isPublic } = req.body;
    const updated = await complaintModel.updateComplaintStatus(complaintId, {
      status,
      comment: comment || '',
      expectedResolutionDate,
      isPublic: isPublic !== undefined ? Boolean(isPublic) : true,
      actor: req.user
    });

    if (isPublic !== false) {
      const authorContact = await complaintModel.getRawAuthorEmail(complaintId);
      if (authorContact) {
        await sendComplaintStatusEmail({
          to: authorContact.email,
          studentName: authorContact.fullName,
          trackingId: updated.trackingId,
          topic: updated.topic,
          status: updated.status,
          comment: comment || '',
          expectedDate: updated.expectedResolutionDate
        });
      }
    }

    const timeline = await complaintModel.getTimeline(complaintId, { includeInternal: true });
    return res.json({
      success: true,
      message: `Complaint ${updated.trackingId} updated`,
      data: { complaint: updated, timeline }
    });
  } catch (err) {
    return next(err);
  }
}

async function studentResolutionAction(req, res, next) {
  try {
    const complaintId = Number(req.params.id);
    const existing = await complaintModel.findById(complaintId);
    if (!existing) {
      return next(new AppError('Complaint not found', 404, 'COMPLAINT_NOT_FOUND'));
    }

    if (existing.isAnonymous || !existing.author || existing.author.id !== req.user.id) {
      return next(new AppError('Only the student who submitted this non-anonymous complaint can confirm or reopen it', 403, 'FORBIDDEN'));
    }

    if (existing.status !== 'Resolved') {
      return next(new AppError('Only complaints in "Resolved" status can be confirmed or reopened', 400, 'INVALID_STATUS_TRANSITION'));
    }

    const { action, reason } = req.body;
    const updated = await complaintModel.studentConfirmOrReopen(complaintId, {
      action,
      reason: reason || '',
      actor: req.user
    });
    const timeline = await complaintModel.getTimeline(complaintId, { includeInternal: false });

    return res.json({
      success: true,
      message: action === 'confirm'
        ? `Complaint ${updated.trackingId} marked as Closed.`
        : `Complaint ${updated.trackingId} reopened for review.`,
      data: { complaint: updated, timeline }
    });
  } catch (err) {
    return next(err);
  }
}

async function exportComplaintsCsv(req, res, next) {
  try {
    const filters = {
      status: req.query.status || '',
      topic: req.query.topic || '',
      urgency: req.query.urgency || '',
      departmentId: req.query.departmentId || '',
      search: req.query.search || '',
      fromDate: req.query.fromDate || '',
      toDate: req.query.toDate || '',
      escalatedOnly: req.query.escalatedOnly === 'true'
    };

    const items = await complaintModel.listAllForExport(filters);
    const rows = items.map((c) => ({
      trackingId: c.trackingId,
      topic: c.topic,
      urgency: c.urgency,
      status: c.status,
      department: c.assignedDepartmentName || 'Unassigned',
      isAnonymous: c.isAnonymous ? 'Yes' : 'No',
      authorName: c.isAnonymous ? 'Anonymous' : (c.author ? c.author.fullName : 'N/A'),
      authorRoll: c.isAnonymous ? 'N/A' : (c.author ? (c.author.rollNumber || '') : ''),
      escalated: c.escalatedToAdmin ? 'Yes' : 'No',
      expectedResolutionDate: c.expectedResolutionDate || '',
      description: c.description,
      createdAt: c.createdAt
    }));

    const csv = toCsv(
      [
        { key: 'trackingId', label: 'Tracking ID' },
        { key: 'topic', label: 'Topic' },
        { key: 'urgency', label: 'Urgency' },
        { key: 'status', label: 'Status' },
        { key: 'department', label: 'Assigned Department' },
        { key: 'isAnonymous', label: 'Anonymous' },
        { key: 'authorName', label: 'Student Name' },
        { key: 'authorRoll', label: 'Roll Number' },
        { key: 'escalated', label: 'Escalated' },
        { key: 'expectedResolutionDate', label: 'Expected Resolution' },
        { key: 'description', label: 'Description' },
        { key: 'createdAt', label: 'Submitted At' }
      ],
      rows
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="voicebox-complaints.csv"');
    return res.send(csv);
  } catch (err) {
    return next(err);
  }
}

async function runEscalationNow(_req, res, next) {
  try {
    const escalated = await runEscalationCheck();
    return res.json({
      success: true,
      message: `Escalation check complete. ${escalated.length} complaint(s) escalated.`,
      data: { escalatedCount: escalated.length, escalated }
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = wrapHandlers({
  submitComplaint,
  trackComplaint,
  listComplaints,
  getComplaintById,
  assignComplaint,
  updateComplaintStatus,
  studentResolutionAction,
  exportComplaintsCsv,
  runEscalationNow
});
