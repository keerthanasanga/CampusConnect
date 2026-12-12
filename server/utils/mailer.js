const nodemailer = require('nodemailer');
const env = require('../config/env');

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;
  if (env.smtp.host && env.smtp.user) {
    transporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.secure,
      auth: {
        user: env.smtp.user,
        pass: env.smtp.pass
      }
    });
  }
  return transporter;
}

async function sendEmail({ to, subject, text, html }) {
  if (!to) return { skipped: true, reason: 'No recipient address' };

  const mailOptions = {
    from: env.smtp.from,
    to,
    subject,
    text,
    html: html || `<p>${text}</p>`
  };

  const client = getTransporter();
  if (!client) {
    if (env.nodeEnv !== 'test') {
      console.log(`[Email Log] To: ${to} | Subject: ${subject} | Body: ${text}`);
    }
    return { mocked: true, to, subject };
  }

  try {
    const info = await client.sendMail(mailOptions);
    return { sent: true, messageId: info.messageId };
  } catch (err) {
    console.error('[Mailer Error]', err.message);
    return { sent: false, error: err.message };
  }
}

async function sendComplaintStatusEmail({ to, studentName, trackingId, topic, status, comment, expectedDate }) {
  if (!to) return { skipped: true };
  const subject = `[VoiceBox ${trackingId}] Status updated to ${status}`;
  const expectedPart = expectedDate ? ` Expected resolution date: ${expectedDate}.` : '';
  const commentPart = comment ? `\nUpdate note: ${comment}` : '';
  const text = `Hello ${studentName || 'Student'},\n\nYour VoiceBox complaint (${trackingId} - ${topic}) is now "${status}".${expectedPart}${commentPart}\n\nTrack progress anytime at ${env.appUrl}/track.html?id=${encodeURIComponent(trackingId)}\n\nRegards,\n${env.collegeName} — Campus Connect`;

  const html = `
    <div style="font-family: 'DM Sans', Arial, sans-serif; color: #16194A; max-width: 560px; margin: 0 auto; padding: 24px; background: #F6F7FC; border-radius: 12px;">
      <h2 style="margin-top: 0; color: #16194A;">VoiceBox Complaint Update</h2>
      <p>Hello ${studentName || 'Student'},</p>
      <p>Your complaint <strong>${trackingId}</strong> (${topic}) has been updated to:</p>
      <p style="display:inline-block; padding: 6px 14px; background: #16194A; color: #fff; border-radius: 999px; font-weight: 600;">${status}</p>
      ${expectedDate ? `<p><strong>Expected Resolution Date:</strong> ${expectedDate}</p>` : ''}
      ${comment ? `<blockquote style="background: #fff; border-left: 4px solid #12B5A2; padding: 10px 14px; margin: 12px 0;">${comment}</blockquote>` : ''}
      <p><a href="${env.appUrl}/track.html?id=${encodeURIComponent(trackingId)}" style="color: #12B5A2; font-weight: 600;">Track your complaint timeline &rarr;</a></p>
      <hr style="border: none; border-top: 1px solid #e0e3f0; margin: 20px 0;">
      <p style="font-size: 12px; color: #5c6282;">${env.collegeName} &bull; Campus Connect Portal</p>
    </div>
  `;

  return sendEmail({ to, subject, text, html });
}

async function sendEscalationEmail({ to, trackingId, topic, urgency, createdAt }) {
  if (!to) return { skipped: true };
  const subject = `[ESCALATED] VoiceBox ${trackingId} unresolved after ${env.escalationDays} days`;
  const text = `Attention Admin,\n\nComplaint ${trackingId} (${topic}, Urgency: ${urgency}) submitted on ${createdAt} has not been resolved within ${env.escalationDays} days and has been automatically escalated to Admin.\n\nReview in Admin Dashboard: ${env.appUrl}/admin-dashboard.html`;
  return sendEmail({ to, subject, text });
}

async function sendPasswordResetEmail({ to, fullName, resetToken }) {
  const resetUrl = `${env.appUrl}/login.html?mode=reset&token=${encodeURIComponent(resetToken)}`;
  const subject = `Reset your ${env.collegeName} Campus Connect password`;
  const text = `Hello ${fullName},\n\nUse this token or link to reset your password (valid for 1 hour):\nToken: ${resetToken}\nLink: ${resetUrl}\n\nIf you did not request this, please ignore this email.`;
  return sendEmail({ to, subject, text });
}

module.exports = {
  sendEmail,
  sendComplaintStatusEmail,
  sendEscalationEmail,
  sendPasswordResetEmail
};
