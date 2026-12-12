const cron = require('node-cron');
const env = require('../config/env');
const complaintModel = require('../models/complaintModel');
const userModel = require('../models/userModel');
const { sendEscalationEmail } = require('../utils/mailer');

let scheduledTask = null;

async function runEscalationCheck() {
  const escalated = await complaintModel.escalateOverdueComplaints(env.escalationDays);
  if (escalated.length > 0) {
    const admins = await userModel.getAdminEmails();
    for (const complaint of escalated) {
      for (const admin of admins) {
        await sendEscalationEmail({
          to: admin.email,
          trackingId: complaint.trackingId,
          topic: complaint.topic,
          urgency: complaint.urgency,
          createdAt: complaint.createdAt
        });
      }
    }
  }
  return escalated;
}

function startEscalationJob() {
  if (env.nodeEnv === 'test' || scheduledTask) return scheduledTask;
  scheduledTask = cron.schedule(env.escalationCron, () => {
    runEscalationCheck().catch((err) => {
      console.error('[Escalation Job Error]', err.message);
    });
  });
  return scheduledTask;
}

function stopEscalationJob() {
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
  }
}

module.exports = {
  runEscalationCheck,
  startEscalationJob,
  stopEscalationJob
};
