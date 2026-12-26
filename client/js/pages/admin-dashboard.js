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
  renderStackedBarChart,
  renderKanbanBoard
} from '../charts.js';

let departmentsCache = [];
let complaintsCache = [];
let assignModal = null;
let newUserModal = null;

function switchSection(name) {
  const sections = ['overview', 'complaints', 'kanban', 'users', 'structure'];
  sections.forEach((sec) => {
    const el = document.getElementById(`sec-${sec}`);
    if (el) el.classList.toggle('d-none', sec !== name);
  });
  document.querySelectorAll('[data-admin-section]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.adminSection === name);
  });
}

function getComplaintFilterParams() {
  return new URLSearchParams({
    search: document.getElementById('adm-search').value.trim(),
    status: document.getElementById('adm-status').value,
    topic: document.getElementById('adm-topic').value,
    urgency: document.getElementById('adm-urgency').value,
    fromDate: document.getElementById('adm-from').value,
    toDate: document.getElementById('adm-to').value,
    escalatedOnly: document.getElementById('adm-escalated').checked ? 'true' : ''
  });
}

function openAssignModalFor(c) {
  document.getElementById('admAssignTitle').textContent = `Triage ${c.trackingId}`;
  document.getElementById('adm-c-id').value = c.id;
  if (c.assignedDepartmentId) {
    document.getElementById('adm-c-dept').value = c.assignedDepartmentId;
  }
  const st = c.status;
  document.getElementById('adm-c-status').value =
    ['Assigned', 'In progress', 'Resolved', 'Closed'].includes(st) ? st : 'Assigned';
  document.getElementById('adm-c-comment').value = '';
  assignModal.show();
}

function bindTriageButtons(root) {
  root.querySelectorAll('.adm-manage-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      openAssignModalFor({
        id: btn.dataset.id,
        trackingId: btn.dataset.tracking,
        assignedDepartmentId: btn.dataset.dept,
        status: btn.dataset.status
      });
    });
  });
}

async function loadStats() {
  try {
    const [statsRes, overviewRes] = await Promise.all([
      apiRequest('/admin/stats'),
      apiRequest('/public/overview')
    ]);
    const c = statsRes.data.complaints;
    const cnt = statsRes.data.counts || {};
    const resolutionPct = c.total > 0 ? Math.round((c.resolved / c.total) * 100) : 0;
    const activePct = c.total > 0 ? Math.round((c.active / c.total) * 100) : 0;

    document.getElementById('sb-count-complaints').textContent = c.total;
    document.getElementById('sb-count-users').textContent = cnt.total_users || 0;

    document.getElementById('adm-kpi-row').innerHTML = `
      <div class="col-6 col-xl-3">
        ${renderStatCard({
          tone: 'blue',
          icon: 'bi-folder2-open',
          label: 'Total Complaints',
          value: c.total,
          trendText: `${c.highUrgencyOpen || 0} high`,
          trendTone: 'info',
          sub: 'All VoiceBox submissions'
        })}
      </div>
      <div class="col-6 col-xl-3">
        ${renderStatCard({
          tone: 'green',
          icon: 'bi-check-circle-fill',
          label: 'Resolved & Closed',
          value: c.resolved,
          trendText: `↑ ${resolutionPct}%`,
          trendTone: 'up',
          sub: 'Completion rate'
        })}
      </div>
      <div class="col-6 col-xl-3">
        ${renderStatCard({
          tone: 'amber',
          icon: 'bi-clock-fill',
          label: 'Active / In Progress',
          value: c.active,
          trendText: `${activePct}% open`,
          trendTone: 'amber',
          sub: 'Pending department action'
        })}
      </div>
      <div class="col-6 col-xl-3">
        ${renderStatCard({
          tone: 'violet',
          icon: 'bi-exclamation-triangle-fill',
          label: 'Escalated (>7 Days)',
          value: c.escalated,
          trendText: c.escalated > 0 ? 'Needs review' : 'On track',
          trendTone: c.escalated > 0 ? 'down' : 'up',
          sub: 'Auto-flagged tickets'
        })}
      </div>
    `;

    // Topic progress bars
    const topicItems = (c.byTopic || []).map((t) => ({
      label: t.topic,
      count: Number(t.count) || 0
    }));
    document.getElementById('adm-topic-progress').innerHTML = renderProgressList(
      topicItems,
      'Complaints will break down by topic here.'
    );

    // Status Donut Chart
    const statusMap = {};
    (c.byStatus || []).forEach((s) => { statusMap[s.status] = Number(s.count) || 0; });
    document.getElementById('adm-status-donut').innerHTML = renderDonutChart({
      total: c.total,
      centerLabel: 'Complaints',
      segments: [
        { label: 'Resolved / Closed', value: (statusMap.Resolved || 0) + (statusMap.Closed || 0), color: '#10B981' },
        { label: 'In Progress', value: (statusMap['In progress'] || 0) + (statusMap.Assigned || 0), color: '#2563EB' },
        { label: 'Received', value: statusMap.Received || 0, color: '#CBD5E1' }
      ]
    });

    // This Week Calendar Strip + Events
    const upcomingEvents = overviewRes.data.upcomingEvents || [];
    const evListHtml = upcomingEvents.length
      ? upcomingEvents
          .slice(0, 3)
          .map(
            (ev, idx) => {
              const dotColors = ['#2563EB', '#EF4444', '#F59E0B'];
              return `
                <a href="/events.html" class="ft-mini-event">
                  <span class="rounded-circle mt-1 flex-shrink-0" style="width:9px;height:9px;background:${dotColors[idx % 3]};"></span>
                  <div class="min-w-0">
                    <div class="fw-bold small text-truncate" style="color: var(--cc-indigo);">${escapeHtml(ev.title)}</div>
                    <div class="text-muted" style="font-size:0.72rem;">${formatDateTime(ev.eventDate)} &bull; ${escapeHtml(ev.venue)}</div>
                  </div>
                </a>
              `;
            }
          )
          .join('')
      : '<div class="small text-muted">No upcoming events scheduled this week.</div>';

    document.getElementById('adm-week-calendar').innerHTML = `
      ${renderWeekStrip(upcomingEvents)}
      <div class="d-grid gap-2">${evListHtml}</div>
    `;

    // Campus Pulse list
    const pulseRows = [
      { icon: 'bi-mortarboard-fill', bg: 'var(--cc-blue-soft)', fg: '#2563EB', label: 'Registered Students', sub: 'Verified student accounts', val: cnt.student_count || 0, pill: 'Active', tone: 'up' },
      { icon: 'bi-person-workspace', bg: 'var(--cc-violet-soft)', fg: '#7C3AED', label: 'Faculty & Dept Heads', sub: 'Handling routed queues', val: cnt.faculty_count || 0, pill: 'Online', tone: 'violet' },
      { icon: 'bi-building-fill', bg: 'var(--cc-teal-soft)', fg: '#059669', label: 'Campus Departments', sub: 'Configured routing units', val: cnt.department_count || 0, pill: 'Active', tone: 'up' },
      { icon: 'bi-megaphone-fill', bg: 'var(--cc-amber-soft)', fg: '#D97706', label: 'Notices Published', sub: 'Official circulars live', val: cnt.notice_count || 0, pill: 'Board', tone: 'amber' },
      { icon: 'bi-bar-chart-fill', bg: 'var(--cc-sky-soft)', fg: '#0284C7', label: 'Active Campus Polls', sub: 'Open for student voting', val: cnt.active_polls || 0, pill: 'Live', tone: 'info' }
    ];
    document.getElementById('adm-campus-pulse').innerHTML = pulseRows
      .map(
        (r) => `
          <div class="ft-pulse-item">
            <div class="d-flex align-items-center gap-2 min-w-0">
              <div class="ft-pulse-avatar" style="background:${r.bg}; color:${r.fg};">
                <i class="bi ${r.icon}"></i>
              </div>
              <div class="min-w-0">
                <div class="fw-bold small" style="color: var(--cc-indigo);">${r.label}</div>
                <div class="text-muted" style="font-size:0.72rem;">${r.sub}</div>
              </div>
            </div>
            <div class="d-flex align-items-center gap-2 flex-shrink-0">
              <strong class="font-mono small" style="color: var(--cc-indigo);">${r.val}</strong>
              <span class="ft-trend ${r.tone}">${r.pill}</span>
            </div>
          </div>
        `
      )
      .join('');
  } catch (err) {
    console.error(err);
  }
}

async function loadDepartmentsAndCategories() {
  const [deptsRes, catsRes] = await Promise.all([
    apiRequest('/admin/departments'),
    apiRequest('/admin/categories')
  ]);

  departmentsCache = deptsRes.data.departments || [];
  const cats = catsRes.data.categories || [];

  const topicSel = document.getElementById('adm-topic');
  topicSel.innerHTML = '<option value="">All Topics</option>' +
    cats.map((c) => `<option value="${escapeHtml(c.name)}">${escapeHtml(c.name)}</option>`).join('');

  const deptOptions = departmentsCache
    .map((d) => `<option value="${d.id}">${escapeHtml(d.name)} (${escapeHtml(d.code)})</option>`)
    .join('');

  document.getElementById('adm-c-dept').innerHTML = deptOptions;
  document.getElementById('cat-default-dept').innerHTML = '<option value="">Default Dept (Optional)</option>' + deptOptions;
  document.getElementById('nu-dept').innerHTML = '<option value="">None</option>' + deptOptions;

  document.getElementById('adm-depts-list').innerHTML = departmentsCache
    .map(
      (d) => `
        <div class="d-flex justify-content-between align-items-center p-2 border rounded-3">
          <div>
            <div class="fw-bold small">${escapeHtml(d.name)} <span class="badge text-bg-light border">${escapeHtml(d.code)}</span></div>
            <div class="text-muted" style="font-size: 0.78rem;">${d.complaint_count || 0} complaints &bull; ${d.faculty_count || 0} faculty</div>
          </div>
          <button type="button" class="btn btn-sm btn-outline-danger del-dept-btn" data-id="${d.id}" aria-label="Delete ${escapeHtml(d.name)}">
            <i class="bi bi-trash"></i>
          </button>
        </div>
      `
    )
    .join('');

  document.getElementById('adm-cats-list').innerHTML = cats
    .map(
      (c) => `
        <div class="d-flex justify-content-between align-items-center p-2 border rounded-3">
          <div>
            <div class="fw-bold small">${escapeHtml(c.name)}</div>
            <div class="text-muted" style="font-size: 0.78rem;">Routes to: ${escapeHtml(c.default_department_name || 'Manual triage')}</div>
          </div>
          <button type="button" class="btn btn-sm btn-outline-danger del-cat-btn" data-id="${c.id}" aria-label="Delete ${escapeHtml(c.name)}">
            <i class="bi bi-trash"></i>
          </button>
        </div>
      `
    )
    .join('');

  document.querySelectorAll('.del-dept-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await apiRequest(`/admin/departments/${btn.dataset.id}`, { method: 'DELETE' });
        showToast('Department removed', 'info');
        loadDepartmentsAndCategories();
      } catch (err) {
        showToast(err.message, 'danger');
      }
    });
  });

  document.querySelectorAll('.del-cat-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await apiRequest(`/admin/categories/${btn.dataset.id}`, { method: 'DELETE' });
        showToast('Category removed', 'info');
        loadDepartmentsAndCategories();
      } catch (err) {
        showToast(err.message, 'danger');
      }
    });
  });
}

function renderComplaintsVisuals(items) {
  document.getElementById('adm-activity-chart').innerHTML = renderStackedBarChart(items);

  const renderTriageBtn = (c) => `
    <button type="button" class="btn btn-sm btn-indigo py-0 px-2 adm-manage-btn" style="font-size:0.72rem;"
      data-id="${c.id}" data-tracking="${escapeHtml(c.trackingId)}"
      data-dept="${c.assignedDepartmentId || ''}" data-status="${escapeHtml(c.status)}">
      Triage
    </button>
  `;

  const boardHtml = renderKanbanBoard(items, { renderAction: renderTriageBtn });
  const prevEl = document.getElementById('adm-kanban-preview');
  const fullEl = document.getElementById('adm-kanban-full');
  if (prevEl) {
    prevEl.innerHTML = boardHtml;
    bindTriageButtons(prevEl);
  }
  if (fullEl) {
    fullEl.innerHTML = boardHtml;
    bindTriageButtons(fullEl);
  }
}

async function loadAdminComplaints() {
  const box = document.getElementById('adm-complaints-table');
  box.innerHTML = renderSpinner('Loading all complaints...');

  const params = getComplaintFilterParams();
  params.set('limit', '50');

  try {
    const res = await apiRequest(`/complaints?${params.toString()}`);
    const items = res.data.items || [];
    complaintsCache = items;
    renderComplaintsVisuals(items);

    if (!items.length) {
      box.innerHTML = renderEmptyState({
        icon: 'bi-filter-circle',
        title: 'No complaints match current filters',
        description: 'Clear or adjust your search filters to view complaints.'
      });
      return;
    }

    box.innerHTML = `
      <div class="cc-card overflow-hidden">
        <div class="table-responsive">
          <table class="table table-hover align-middle mb-0">
            <thead class="table-light">
              <tr>
                <th>ID</th>
                <th>Topic &amp; Summary</th>
                <th>Author</th>
                <th>Urgency</th>
                <th>Status</th>
                <th>Department</th>
                <th>Date</th>
                <th class="text-end">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${items
                .map(
                  (c) => `
                    <tr>
                      <td>
                        <span class="fw-bold font-mono small" style="color: var(--cc-blue);">${escapeHtml(c.trackingId)}</span>
                        ${c.escalatedToAdmin ? '<div><span class="badge text-bg-danger mt-1">Escalated</span></div>' : ''}
                      </td>
                      <td style="max-width: 280px;">
                        <div class="fw-semibold small">${escapeHtml(c.topic)}</div>
                        <div class="small text-muted text-truncate">${escapeHtml(c.description)}</div>
                      </td>
                      <td class="small">
                        ${c.isAnonymous ? '<span class="badge text-bg-secondary"><i class="bi bi-incognito me-1"></i>Anonymous</span>' : escapeHtml(c.author ? `${c.author.fullName} (${c.author.rollNumber || ''})` : 'N/A')}
                      </td>
                      <td>${getUrgencyBadge(c.urgency)}</td>
                      <td>${getStatusBadge(c.status)}</td>
                      <td class="small">${escapeHtml(c.assignedDepartmentName || 'Unassigned')}</td>
                      <td class="small text-muted">${formatDate(c.createdAt)}</td>
                      <td class="text-end text-nowrap">
                        <a href="/track.html?id=${encodeURIComponent(c.trackingId)}" class="btn btn-sm btn-light border" title="View Timeline"><i class="bi bi-eye"></i></a>
                        <button type="button" class="btn btn-sm btn-indigo adm-manage-btn" data-id="${c.id}" data-tracking="${escapeHtml(c.trackingId)}" data-dept="${c.assignedDepartmentId || ''}" data-status="${escapeHtml(c.status)}">
                          Triage
                        </button>
                      </td>
                    </tr>
                  `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    bindTriageButtons(box);
  } catch (err) {
    box.innerHTML = renderEmptyState({
      icon: 'bi-exclamation-triangle',
      title: 'Error loading complaints',
      description: err.message
    });
  }
}

async function loadUsers() {
  const box = document.getElementById('adm-users-table');
  box.innerHTML = renderSpinner('Loading users...');
  const params = new URLSearchParams({
    search: document.getElementById('usr-search').value.trim(),
    role: document.getElementById('usr-role').value,
    limit: '30'
  });

  try {
    const res = await apiRequest(`/admin/users?${params.toString()}`);
    const items = res.data.items || [];
    box.innerHTML = `
      <div class="cc-card overflow-hidden">
        <div class="table-responsive">
          <table class="table table-hover align-middle mb-0">
            <thead class="table-light">
              <tr>
                <th>Name</th>
                <th>Email / Roll</th>
                <th>Role</th>
                <th>Department</th>
                <th>Status</th>
                <th class="text-end">Toggle Active</th>
              </tr>
            </thead>
            <tbody>
              ${items
                .map(
                  (u) => `
                    <tr>
                      <td class="fw-semibold">${escapeHtml(u.full_name)}</td>
                      <td class="small">
                        <div>${escapeHtml(u.email)}</div>
                        ${u.roll_number ? `<span class="text-muted font-mono">${escapeHtml(u.roll_number)}</span>` : ''}
                      </td>
                      <td><span class="badge text-bg-light border text-uppercase">${escapeHtml(u.role)}</span></td>
                      <td class="small">${escapeHtml(u.department_name || '—')}</td>
                      <td>${u.is_active ? '<span class="ft-trend up">Active</span>' : '<span class="ft-trend down">Inactive</span>'}</td>
                      <td class="text-end">
                        <button type="button" class="btn btn-sm ${u.is_active ? 'btn-outline-danger' : 'btn-outline-success'} toggle-user-btn" data-id="${u.id}" data-active="${u.is_active ? '1' : '0'}">
                          ${u.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    box.querySelectorAll('.toggle-user-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextActive = btn.dataset.active !== '1';
        try {
          await apiRequest(`/admin/users/${btn.dataset.id}`, {
            method: 'PATCH',
            body: { isActive: nextActive }
          });
          showToast('User status updated', 'success');
          loadUsers();
          loadStats();
        } catch (err) {
          showToast(err.message, 'danger');
        }
      });
    });
  } catch (err) {
    box.innerHTML = renderEmptyState({ icon: 'bi-people', title: 'Error loading users', description: err.message });
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  await initLayout('');
  const user = await requireAuth(['admin']);
  if (!user) return;

  document.getElementById('admin-name-greeting').textContent = (user.full_name || 'Admin').split(' ')[0];
  document.getElementById('admin-today-chip').textContent = new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });

  document.querySelectorAll('[data-admin-section]').forEach((btn) => {
    btn.addEventListener('click', () => switchSection(btn.dataset.adminSection));
  });
  document.querySelectorAll('[data-jump-section]').forEach((btn) => {
    btn.addEventListener('click', () => switchSection(btn.dataset.jumpSection));
  });

  assignModal = new window.bootstrap.Modal(document.getElementById('adminAssignModal'));
  newUserModal = new window.bootstrap.Modal(document.getElementById('newUserModal'));

  await loadDepartmentsAndCategories();
  loadStats();
  loadAdminComplaints();
  loadUsers();

  document.getElementById('adm-complaint-filters').addEventListener('submit', (e) => {
    e.preventDefault();
    loadAdminComplaints();
  });

  document.getElementById('adm-user-filter').addEventListener('submit', (e) => {
    e.preventDefault();
    loadUsers();
  });

  document.getElementById('adm-assign-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('adm-c-id').value;
    const deptId = Number(document.getElementById('adm-c-dept').value);
    const status = document.getElementById('adm-c-status').value;
    const comment = document.getElementById('adm-c-comment').value.trim();

    try {
      await apiRequest(`/complaints/${id}/assign`, {
        method: 'PATCH',
        body: { departmentId: deptId, comment }
      });
      await apiRequest(`/complaints/${id}/status`, {
        method: 'PATCH',
        body: { status, comment }
      });
      assignModal.hide();
      showToast('Complaint updated and routed', 'success');
      loadStats();
      loadAdminComplaints();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  });

  document.getElementById('export-csv-btn').addEventListener('click', async () => {
    try {
      const params = getComplaintFilterParams();
      const blob = await apiRequest(`/complaints/export/csv?${params.toString()}`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'voicebox-complaints.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('CSV report exported', 'success');
    } catch (err) {
      showToast(err.message, 'danger');
    }
  });

  document.getElementById('run-escalation-btn').addEventListener('click', async () => {
    try {
      const res = await apiRequest('/complaints/escalate/run', { method: 'POST' });
      showToast(res.message, 'info');
      loadStats();
      loadAdminComplaints();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  });

  document.getElementById('add-dept-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/admin/departments', {
        method: 'POST',
        body: {
          name: document.getElementById('dept-name').value.trim(),
          code: document.getElementById('dept-code').value.trim()
        }
      });
      e.target.reset();
      showToast('Department added', 'success');
      loadDepartmentsAndCategories();
      loadStats();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  });

  document.getElementById('add-cat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/admin/categories', {
        method: 'POST',
        body: {
          name: document.getElementById('cat-name').value.trim(),
          defaultDepartmentId: document.getElementById('cat-default-dept').value || null
        }
      });
      e.target.reset();
      showToast('Category added', 'success');
      loadDepartmentsAndCategories();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  });

  document.getElementById('adm-create-user-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/admin/users', {
        method: 'POST',
        body: {
          fullName: document.getElementById('nu-name').value.trim(),
          email: document.getElementById('nu-email').value.trim(),
          role: document.getElementById('nu-role').value,
          departmentId: document.getElementById('nu-dept').value || null,
          password: document.getElementById('nu-pass').value
        }
      });
      e.target.reset();
      newUserModal.hide();
      showToast('User account created', 'success');
      loadUsers();
      loadStats();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  });
});
