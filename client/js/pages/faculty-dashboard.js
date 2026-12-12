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

let facModal = null;

async function loadFacultyComplaints() {
  const container = document.getElementById('fac-complaints-container');
  container.innerHTML = renderSpinner('Loading department complaints...');

  const params = new URLSearchParams({
    search: document.getElementById('fac-search').value.trim(),
    status: document.getElementById('fac-status').value,
    urgency: document.getElementById('fac-urgency').value,
    limit: '30'
  });

  try {
    const res = await apiRequest(`/complaints?${params.toString()}`);
    const items = res.data.items || [];

    document.getElementById('fac-stat-total').textContent = items.length;
    document.getElementById('fac-stat-progress').textContent = items.filter((c) => c.status === 'In progress').length;
    document.getElementById('fac-stat-high').textContent = items.filter(
      (c) => c.urgency === 'High' && !['Resolved', 'Closed'].includes(c.status)
    ).length;
    document.getElementById('fac-stat-resolved').textContent = items.filter(
      (c) => ['Resolved', 'Closed'].includes(c.status)
    ).length;

    if (!items.length) {
      container.innerHTML = renderEmptyState({
        icon: 'bi-check2-all',
        title: 'No complaints in your department queue',
        description: 'Everything matching your filter is cleared.'
      });
      return;
    }

    container.innerHTML = `<div class="row g-3">${items
      .map(
        (c) => `
          <div class="col-12">
            <article class="cc-card p-3 p-md-4">
              <div class="d-flex flex-column flex-lg-row justify-content-between align-items-lg-start gap-3">
                <div class="flex-grow-1">
                  <div class="d-flex flex-wrap align-items-center gap-2 mb-2">
                    <span class="badge text-bg-dark">${escapeHtml(c.trackingId)}</span>
                    ${getStatusBadge(c.status)}
                    ${getUrgencyBadge(c.urgency)}
                    <span class="badge bg-light text-dark border">${escapeHtml(c.topic)}</span>
                    ${c.isAnonymous ? '<span class="badge text-bg-secondary"><i class="bi bi-incognito me-1"></i>Anonymous</span>' : `<span class="small text-muted">By ${escapeHtml(c.author ? c.author.fullName : 'Student')} (${escapeHtml(c.author ? c.author.rollNumber || '' : '')})</span>`}
                    ${c.escalatedToAdmin ? '<span class="badge text-bg-danger">Escalated</span>' : ''}
                  </div>
                  <p class="mb-2">${escapeHtml(c.description)}</p>
                  <div class="small text-muted d-flex flex-wrap gap-3">
                    <span><i class="bi bi-calendar3 me-1"></i>Submitted ${formatDateTime(c.createdAt)}</span>
                    <span><i class="bi bi-clock me-1"></i>ETA: ${c.expectedResolutionDate ? formatDate(c.expectedResolutionDate) : 'Not set'}</span>
                    ${c.attachmentUrl ? `<a href="${escapeHtml(c.attachmentUrl)}" target="_blank" rel="noopener"><i class="bi bi-paperclip me-1"></i>Attachment</a>` : ''}
                  </div>
                </div>
                <div class="d-flex gap-2 flex-shrink-0">
                  <button type="button" class="btn btn-sm btn-indigo fac-open-upd-btn" data-id="${c.id}">
                    <i class="bi bi-pencil-square me-1"></i>Update &amp; Timeline
                  </button>
                </div>
              </div>
            </article>
          </div>
        `
      )
      .join('')}</div>`;

    container.querySelectorAll('.fac-open-upd-btn').forEach((btn) => {
      btn.addEventListener('click', () => openUpdateModal(btn.dataset.id));
    });
  } catch (err) {
    container.innerHTML = renderEmptyState({
      icon: 'bi-exclamation-triangle',
      title: 'Unable to load complaints',
      description: err.message
    });
  }
}

async function loadFacultyLostFound() {
  const container = document.getElementById('fac-lost-found-container');
  container.innerHTML = renderSpinner('Loading Lost & Found reports...');

  try {
    const res = await apiRequest('/lost-found/review');
    const items = res.data.items || [];
    if (!items.length) {
      container.innerHTML = renderEmptyState({
        icon: 'bi-box-seam',
        title: 'No Lost & Found reports yet',
        description: 'New campus reports will appear here for faculty follow-up.'
      });
      return;
    }

    container.innerHTML = `<div class="row g-3">${items.map((item) => `
      <div class="col-12">
        <article class="cc-card p-3 p-md-4">
          <div class="d-flex flex-column flex-lg-row justify-content-between align-items-lg-start gap-3">
            <div class="flex-grow-1">
              <div class="d-flex flex-wrap align-items-center gap-2 mb-2">
                <span class="badge ${item.itemType === 'lost' ? 'text-bg-danger' : 'text-bg-success'}">${escapeHtml(item.itemType)}</span>
                <span class="badge ${item.status === 'open' ? 'text-bg-warning text-dark' : 'text-bg-secondary'}">${escapeHtml(item.status)}</span>
                <span class="badge bg-light text-dark border">${escapeHtml(item.category)}</span>
              </div>
              <h3 class="h5 fw-bold mb-2">${escapeHtml(item.title)}</h3>
              <p class="mb-2">${escapeHtml(item.description)}</p>
              <div class="small text-muted d-flex flex-wrap gap-3">
                <span><i class="bi bi-geo-alt me-1"></i>${escapeHtml(item.location)}</span>
                <span><i class="bi bi-calendar3 me-1"></i>${formatDate(item.itemDate)}</span>
                <span><i class="bi bi-person me-1"></i>${escapeHtml(item.posterName)}</span>
                <span><i class="bi bi-envelope me-1"></i>${item.contactCount} contact request${item.contactCount === 1 ? '' : 's'}</span>
              </div>
            </div>
            <div class="d-flex flex-wrap gap-2 flex-shrink-0">
              ${item.itemType === 'lost' && item.status === 'open'
                ? `<a class="btn btn-sm btn-indigo" href="/lost-found.html?matchItem=${item.id}"><i class="bi bi-search me-1"></i>Find matches</a>`
                : ''}
              ${item.status === 'open'
                ? `<button type="button" class="btn btn-sm btn-teal fac-lf-return-btn" data-id="${item.id}"><i class="bi bi-check2-circle me-1"></i>Mark returned</button>`
                : ''}
            </div>
          </div>
        </article>
      </div>
    `).join('')}</div>`;

    container.querySelectorAll('.fac-lf-return-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const result = await apiRequest(`/lost-found/${btn.dataset.id}/return`, { method: 'PATCH' });
          showToast(result.message, 'success');
          loadFacultyLostFound();
        } catch (err) {
          showToast(err.message, 'danger');
        }
      });
    });
  } catch (err) {
    container.innerHTML = renderEmptyState({
      icon: 'bi-exclamation-triangle',
      title: 'Unable to load Lost & Found reports',
      description: err.message
    });
  }
}

async function openUpdateModal(id) {
  try {
    const res = await apiRequest(`/complaints/${id}`);
    const { complaint, timeline } = res.data;

    document.getElementById('facModalTitle').textContent = `Manage ${complaint.trackingId} — ${complaint.topic}`;
    document.getElementById('fac-upd-id').value = complaint.id;
    document.getElementById('fac-upd-status').value =
      ['Assigned', 'In progress', 'Resolved'].includes(complaint.status) ? complaint.status : 'Assigned';
    document.getElementById('fac-upd-eta').value = complaint.expectedResolutionDate || '';
    document.getElementById('fac-upd-comment').value = '';
    document.getElementById('fac-upd-public').checked = true;

    const tlEl = document.getElementById('fac-modal-timeline');
    tlEl.innerHTML = timeline
      .map(
        (t) => `
          <div class="border-start border-2 ps-2 mb-2">
            <div class="fw-semibold">${escapeHtml(t.status)} &bull; ${escapeHtml(t.actorName)} ${t.isPublic ? '' : '<span class="badge text-bg-secondary">Internal</span>'}</div>
            <div class="text-muted">${escapeHtml(t.comment)} <span class="ms-2">(${formatDateTime(t.createdAt)})</span></div>
          </div>
        `
      )
      .join('');

    facModal.show();
  } catch (err) {
    showToast(err.message, 'danger');
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  await initLayout('');
  const user = await requireAuth(['faculty', 'admin']);
  if (!user) return;

  document.getElementById('faculty-dept-title').textContent = user.department_name
    ? `${user.department_name} — VoiceBox Queue`
    : 'Department Head Queue';

  facModal = new window.bootstrap.Modal(document.getElementById('facultyUpdateModal'));

  document.getElementById('fac-filter-form').addEventListener('submit', (e) => {
    e.preventDefault();
    loadFacultyComplaints();
  });

  document.getElementById('fac-update-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('fac-upd-id').value;
    try {
      const res = await apiRequest(`/complaints/${id}/status`, {
        method: 'PATCH',
        body: {
          status: document.getElementById('fac-upd-status').value,
          expectedResolutionDate: document.getElementById('fac-upd-eta').value || null,
          comment: document.getElementById('fac-upd-comment').value.trim(),
          isPublic: document.getElementById('fac-upd-public').checked
        }
      });
      facModal.hide();
      showToast(res.message, 'success');
      loadFacultyComplaints();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  });

  loadFacultyComplaints();
  if (user.role === 'faculty') {
    loadFacultyLostFound();
  } else {
    document.getElementById('fac-lost-found-container').innerHTML = renderEmptyState({
      icon: 'bi-shield-lock',
      title: 'Faculty-only recovery desk',
      description: 'Private Lost & Found reports are available to faculty members.'
    });
  }
});
