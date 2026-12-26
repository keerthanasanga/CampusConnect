import { apiRequest } from '../api.js';
import {
  initLayout,
  escapeHtml,
  formatDate,
  formatDateTime,
  getStatusBadge,
  getUrgencyBadge,
  renderSpinner,
  renderEmptyState
} from '../common.js';

const STAGES = ['Received', 'Assigned', 'In progress', 'Resolved', 'Closed'];

function renderComplaintResult(complaint, timeline) {
  const currentIdx = STAGES.indexOf(complaint.status);

  const stepperHtml = STAGES.map((stage, idx) => {
    let cls = '';
    if (idx < currentIdx) cls = 'done';
    else if (idx === currentIdx) cls = 'current';
    const icon = idx < currentIdx ? '<i class="bi bi-check-lg"></i>' : idx + 1;
    return `
      <div class="vb-step ${cls}">
        <div class="vb-step-dot">${icon}</div>
        <div class="vb-step-label">${stage}</div>
      </div>
    `;
  }).join('');

  const timelineHtml = timeline.length
    ? timeline
        .map(
          (item) => `
            <div class="vb-timeline-item">
              <div class="vb-timeline-marker"></div>
              <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-1">
                <div class="fw-bold">${escapeHtml(item.status)} <span class="text-muted fw-normal small">&bull; ${escapeHtml(item.actorName)}</span></div>
                <span class="small text-muted">${formatDateTime(item.createdAt)}</span>
              </div>
              <p class="small text-muted mb-0">${escapeHtml(item.comment)}</p>
            </div>
          `
        )
        .join('')
    : '<p class="text-muted small mb-0">No timeline entries yet.</p>';

  return `
    <div class="cc-card p-4 p-md-5 mb-4">
      <div class="d-flex flex-wrap justify-content-between align-items-start gap-3 mb-4">
        <div>
          <div class="d-flex flex-wrap align-items-center gap-2 mb-2">
            <span class="badge rounded-pill text-bg-dark font-mono fs-6 px-3">${escapeHtml(complaint.trackingId)}</span>
            ${getStatusBadge(complaint.status)}
            ${getUrgencyBadge(complaint.urgency)}
            ${complaint.isAnonymous ? '<span class="badge rounded-pill text-bg-secondary"><i class="bi bi-incognito me-1"></i>Anonymous</span>' : ''}
            ${complaint.escalatedToAdmin ? '<span class="badge rounded-pill text-bg-danger"><i class="bi bi-exclamation-triangle me-1"></i>Auto-Escalated</span>' : ''}
          </div>
          <h2 class="h4 fw-bold mb-1">${escapeHtml(complaint.topic)}</h2>
          <p class="small text-muted mb-0">Submitted on ${formatDateTime(complaint.createdAt)}</p>
        </div>
        <div class="text-md-end small">
          <div><span class="text-muted">Assigned Department:</span> <strong>${escapeHtml(complaint.assignedDepartmentName || 'Pending Assignment')}</strong></div>
          <div><span class="text-muted">Expected Resolution:</span> <strong>${complaint.expectedResolutionDate ? formatDate(complaint.expectedResolutionDate) : 'TBD'}</strong></div>
        </div>
      </div>

      <div class="p-3 rounded-3 mb-4" style="background: var(--cc-bg);">
        <div class="small fw-bold text-uppercase text-muted mb-1">Complaint Summary</div>
        <p class="mb-0">${escapeHtml(complaint.description)}</p>
        ${complaint.attachmentUrl ? `<div class="mt-2"><a href="${escapeHtml(complaint.attachmentUrl)}" target="_blank" rel="noopener" class="btn btn-sm btn-outline-indigo"><i class="bi bi-paperclip me-1"></i>View Attachment</a></div>` : ''}
      </div>

      <h3 class="h6 fw-bold text-uppercase text-muted mb-3">Progress Stages</h3>
      <div class="vb-stepper mb-5">${stepperHtml}</div>

      <h3 class="h6 fw-bold text-uppercase text-muted mb-3">Activity Timeline</h3>
      <div class="vb-timeline">${timelineHtml}</div>
    </div>
  `;
}

async function lookupTrackingId(rawId) {
  const area = document.getElementById('track-result-area');
  const id = rawId.trim().toUpperCase();
  if (!id) return;

  document.getElementById('track-id-input').value = id;
  area.innerHTML = renderSpinner(`Looking up ${id}...`);

  try {
    const res = await apiRequest(`/complaints/track/${encodeURIComponent(id)}`);
    area.innerHTML = renderComplaintResult(res.data.complaint, res.data.timeline);
  } catch (err) {
    area.innerHTML = renderEmptyState({
      icon: 'bi-search',
      title: `Complaint "${id}" not found`,
      description: err.message || 'Check your tracking ID format (for example, VB-4821) and try again.',
      actionHtml: '<a href="/submit-complaint.html" class="btn btn-amber btn-sm">Submit a New Complaint</a>'
    });
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  await initLayout('track');

  const params = new URLSearchParams(window.location.search);
  const initialId = params.get('id');
  if (initialId) {
    lookupTrackingId(initialId);
  } else {
    document.getElementById('track-result-area').innerHTML = renderEmptyState({
      icon: 'bi-upc-scan',
      title: 'Enter a Tracking ID above',
      description: 'Every VoiceBox submission generates a unique ID such as VB-4821. Click a sample ID above or paste your own.'
    });
  }

  document.getElementById('track-search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = document.getElementById('track-id-input').value.trim();
    if (!id) return;
    const url = new URL(window.location);
    url.searchParams.set('id', id.toUpperCase());
    window.history.replaceState({}, '', url);
    lookupTrackingId(id);
  });

  document.querySelectorAll('.sample-track-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      const url = new URL(window.location);
      url.searchParams.set('id', id);
      window.history.replaceState({}, '', url);
      lookupTrackingId(id);
    });
  });
});
