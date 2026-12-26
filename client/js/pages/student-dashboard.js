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
import {
  renderStatCard,
  renderDonutChart,
  renderProgressList,
  renderWeekStrip,
  renderKanbanBoard
} from '../charts.js';

let resolutionModalInstance = null;

function switchView(view) {
  document.getElementById('student-complaints-list').classList.toggle('d-none', view !== 'list');
  document.getElementById('student-complaints-board').classList.toggle('d-none', view !== 'board');
  document.querySelectorAll('[data-stu-view]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.stuView === view);
  });
}

async function loadCampusWeek() {
  try {
    const res = await apiRequest('/public/overview');
    const upcomingEvents = res.data.upcomingEvents || [];
    const evListHtml = upcomingEvents.length
      ? upcomingEvents
          .slice(0, 2)
          .map(
            (ev, idx) => `
              <a href="/events.html" class="ft-mini-event">
                <span class="rounded-circle mt-1 flex-shrink-0" style="width:9px;height:9px;background:${idx === 0 ? '#2563EB' : '#F59E0B'};"></span>
                <div class="min-w-0">
                  <div class="fw-bold small text-truncate" style="color: var(--cc-indigo);">${escapeHtml(ev.title)}</div>
                  <div class="text-muted" style="font-size:0.72rem;">${formatDateTime(ev.eventDate)}</div>
                </div>
              </a>
            `
          )
          .join('')
      : '<div class="small text-muted">No upcoming events right now.</div>';
    document.getElementById('stu-week-calendar').innerHTML = `${renderWeekStrip(upcomingEvents)}<div class="d-grid gap-2">${evListHtml}</div>`;
  } catch {
    document.getElementById('stu-week-calendar').innerHTML = renderWeekStrip([]);
  }
}

async function loadMyComplaints() {
  const container = document.getElementById('student-complaints-list');
  const boardContainer = document.getElementById('student-complaints-board');
  container.innerHTML = renderSpinner('Loading your complaints...');

  const params = new URLSearchParams({
    search: document.getElementById('sf-search').value.trim(),
    status: document.getElementById('sf-status').value,
    urgency: document.getElementById('sf-urgency').value,
    limit: '50'
  });

  try {
    const res = await apiRequest(`/complaints?${params.toString()}`);
    const items = res.data.items || [];

    const total = items.length;
    const inProg = items.filter((c) => ['Assigned', 'In progress'].includes(c.status)).length;
    const resolved = items.filter((c) => ['Resolved', 'Closed'].includes(c.status)).length;
    const received = items.filter((c) => c.status === 'Received').length;
    const high = items.filter((c) => c.urgency === 'High' && !['Resolved', 'Closed'].includes(c.status)).length;
    const resPct = total ? Math.round((resolved / total) * 100) : 0;

    document.getElementById('stu-sb-total').textContent = total;
    document.getElementById('stu-kpi-row').innerHTML = `
      <div class="col-6 col-xl-3">${renderStatCard({ tone: 'blue', icon: 'bi-chat-square-text-fill', label: 'Submitted', value: total, trendText: `${received} new`, trendTone: 'info', sub: 'Non-anonymous tickets' })}</div>
      <div class="col-6 col-xl-3">${renderStatCard({ tone: 'amber', icon: 'bi-clock-history', label: 'In Progress', value: inProg, trendText: 'Active', trendTone: 'amber', sub: 'Being reviewed' })}</div>
      <div class="col-6 col-xl-3">${renderStatCard({ tone: 'green', icon: 'bi-check-circle-fill', label: 'Resolved / Closed', value: resolved, trendText: `↑ ${resPct}%`, trendTone: 'up', sub: 'Completion rate' })}</div>
      <div class="col-6 col-xl-3">${renderStatCard({ tone: 'violet', icon: 'bi-flag-fill', label: 'High Priority', value: high, trendText: high ? 'Open' : 'Clear', trendTone: high ? 'down' : 'up', sub: 'Active urgent items' })}</div>
    `;

    const topicCounts = {};
    items.forEach((c) => { topicCounts[c.topic] = (topicCounts[c.topic] || 0) + 1; });
    document.getElementById('stu-topic-progress').innerHTML = renderProgressList(
      Object.entries(topicCounts).map(([label, count]) => ({ label, count })),
      'Submit a complaint to see your topic stats.'
    );

    document.getElementById('stu-status-donut').innerHTML = renderDonutChart({
      total,
      centerLabel: 'My Tickets',
      segments: [
        { label: 'Resolved / Closed', value: resolved, color: '#10B981' },
        { label: 'In Progress', value: inProg, color: '#2563EB' },
        { label: 'Received', value: received, color: '#CBD5E1' }
      ]
    });

    boardContainer.innerHTML = `<div class="ft-panel">${renderKanbanBoard(items)}</div>`;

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
                    <span class="badge text-bg-dark font-mono">${escapeHtml(c.trackingId)}</span>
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

  document.getElementById('student-name-heading').textContent = (user.full_name || 'Student').split(' ')[0];
  resolutionModalInstance = new window.bootstrap.Modal(document.getElementById('resolutionModal'));

  document.querySelectorAll('[data-stu-view]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.stuView));
  });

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

  loadCampusWeek();
  loadMyComplaints();
});
