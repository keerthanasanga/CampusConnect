import { apiRequest } from '../api.js';
import {
  initLayout,
  requireAuth,
  escapeHtml,
  formatDate,
  formatDateTime,
  getStatusBadge,
  getUrgencyBadge,
  renderSpinner,
  renderEmptyState,
  showToast
} from '../common.js';

let resolutionModalInstance = null;

async function loadMyComplaints() {
  const container = document.getElementById('student-complaints-list');
  container.innerHTML = renderSpinner('Loading your complaints...');

  const params = new URLSearchParams({
    search: document.getElementById('sf-search').value.trim(),
    status: document.getElementById('sf-status').value,
    urgency: document.getElementById('sf-urgency').value,
    limit: '25'
  });

  try {
    const res = await apiRequest(`/complaints?${params.toString()}`);
    const items = res.data.items || [];

    if (!items.length) {
      container.innerHTML = renderEmptyState({
        icon: 'bi-inbox',
        title: 'No complaints match your filter',
        description: 'Only non-anonymous complaints submitted by your account appear here. Anonymous submissions can be checked on the Track page using their VB-ID.',
        actionHtml: '<a href="/submit-complaint.html" class="btn btn-amber">Submit a Complaint</a>'
      });
      return;
    }

    container.innerHTML = `<div class="row g-3">${items
      .map(
        (c) => `
          <div class="col-12">
            <article class="cc-card p-3 p-md-4">
              <div class="d-flex flex-column flex-md-row justify-content-between align-items-md-start gap-3">
                <div class="flex-grow-1">
                  <div class="d-flex flex-wrap align-items-center gap-2 mb-2">
                    <span class="badge text-bg-dark">${escapeHtml(c.trackingId)}</span>
                    ${getStatusBadge(c.status)}
                    ${getUrgencyBadge(c.urgency)}
                    <span class="badge bg-light text-dark border">${escapeHtml(c.topic)}</span>
                    ${c.escalatedToAdmin ? '<span class="badge text-bg-danger">Escalated</span>' : ''}
                  </div>
                  <p class="mb-2">${escapeHtml(c.description)}</p>
                  <div class="small text-muted d-flex flex-wrap gap-3">
                    <span><i class="bi bi-building me-1"></i>${escapeHtml(c.assignedDepartmentName || 'Pending assignment')}</span>
                    <span><i class="bi bi-calendar3 me-1"></i>Submitted ${formatDateTime(c.createdAt)}</span>
                    ${c.expectedResolutionDate ? `<span><i class="bi bi-clock me-1"></i>ETA: ${formatDate(c.expectedResolutionDate)}</span>` : ''}
                  </div>
                </div>
                <div class="d-flex flex-wrap gap-2 flex-shrink-0">
                  <a href="/track.html?id=${encodeURIComponent(c.trackingId)}" class="btn btn-sm btn-outline-indigo">
                    <i class="bi bi-eye me-1"></i>Timeline
                  </a>
                  ${
                    c.status === 'Resolved'
                      ? `
                        <button type="button" class="btn btn-sm btn-teal action-res-btn" data-id="${c.id}" data-tracking="${escapeHtml(c.trackingId)}" data-action="confirm">
                          <i class="bi bi-check2-circle me-1"></i>Confirm Fix
                        </button>
                        <button type="button" class="btn btn-sm btn-rose action-res-btn" data-id="${c.id}" data-tracking="${escapeHtml(c.trackingId)}" data-action="reopen">
                          <i class="bi bi-arrow-counterclockwise me-1"></i>Reopen
                        </button>
                      `
                      : ''
                  }
                </div>
              </div>
            </article>
          </div>
        `
      )
      .join('')}</div>`;

    container.querySelectorAll('.action-res-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.action;
        document.getElementById('res-complaint-id').value = btn.dataset.id;
        document.getElementById('res-action-type').value = action;
        document.getElementById('res-reason').value = '';
        document.getElementById('resolutionModalTitle').textContent =
          action === 'confirm'
            ? `Confirm Resolution — ${btn.dataset.tracking}`
            : `Reopen Complaint — ${btn.dataset.tracking}`;
        document.getElementById('res-modal-desc').textContent =
          action === 'confirm'
            ? 'Confirming closes this complaint and notifies the department.'
            : 'Reopening returns this complaint to In progress so the department can review it again.';
        const submitBtn = document.getElementById('res-submit-btn');
        submitBtn.className = action === 'confirm' ? 'btn btn-teal' : 'btn btn-rose';
        submitBtn.textContent = action === 'confirm' ? 'Confirm & Close' : 'Reopen Complaint';
        resolutionModalInstance.show();
      });
    });
  } catch (err) {
    container.innerHTML = renderEmptyState({
      icon: 'bi-exclamation-triangle',
      title: 'Could not load complaints',
      description: err.message
    });
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  await initLayout('');
  const user = await requireAuth(['student']);
  if (!user) return;

  document.getElementById('student-name-heading').textContent = user.full_name;
  resolutionModalInstance = new window.bootstrap.Modal(document.getElementById('resolutionModal'));

  document.getElementById('student-filter-form').addEventListener('submit', (e) => {
    e.preventDefault();
    loadMyComplaints();
  });

  document.getElementById('resolution-action-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('res-complaint-id').value;
    const action = document.getElementById('res-action-type').value;
    const reason = document.getElementById('res-reason').value.trim();

    try {
      const res = await apiRequest(`/complaints/${id}/resolution`, {
        method: 'PATCH',
        body: { action, reason }
      });
      resolutionModalInstance.hide();
      showToast(res.message, 'success');
      loadMyComplaints();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  });

  loadMyComplaints();
});
