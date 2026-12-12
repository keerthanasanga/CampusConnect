import { apiRequest } from '../api.js';
import {
  initLayout,
  requireAuth,
  escapeHtml,
  formatDate,
  getStatusBadge,
  getUrgencyBadge,
  renderSpinner,
  renderEmptyState,
  showToast
} from '../common.js';

let departmentsCache = [];
let assignModal = null;
let newUserModal = null;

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

async function loadStats() {
  try {
    const res = await apiRequest('/admin/stats');
    const c = res.data.complaints;
    document.getElementById('adm-total-complaints').textContent = c.total;
    document.getElementById('adm-active-complaints').textContent = c.active;
    document.getElementById('adm-escalated-complaints').textContent = c.escalated;
    document.getElementById('adm-resolved-complaints').textContent = c.resolved;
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

  // Populate dropdowns
  const topicSel = document.getElementById('adm-topic');
  topicSel.innerHTML = '<option value="">All Topics</option>' +
    cats.map((c) => `<option value="${escapeHtml(c.name)}">${escapeHtml(c.name)}</option>`).join('');

  const deptOptions = departmentsCache
    .map((d) => `<option value="${d.id}">${escapeHtml(d.name)} (${escapeHtml(d.code)})</option>`)
    .join('');

  document.getElementById('adm-c-dept').innerHTML = deptOptions;
  document.getElementById('cat-default-dept').innerHTML = '<option value="">Default Dept (Optional)</option>' + deptOptions;
  document.getElementById('nu-dept').innerHTML = '<option value="">None</option>' + deptOptions;

  // Render Structure lists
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

async function loadAdminComplaints() {
  const box = document.getElementById('adm-complaints-table');
  box.innerHTML = renderSpinner('Loading all complaints...');

  const params = getComplaintFilterParams();
  params.set('limit', '30');

  try {
    const res = await apiRequest(`/complaints?${params.toString()}`);
    const items = res.data.items || [];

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
                        <span class="fw-bold">${escapeHtml(c.trackingId)}</span>
                        ${c.escalatedToAdmin ? '<div class="badge text-bg-danger mt-1">Escalated</div>' : ''}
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

    box.querySelectorAll('.adm-manage-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById('admAssignTitle').textContent = `Triage ${btn.dataset.tracking}`;
        document.getElementById('adm-c-id').value = btn.dataset.id;
        if (btn.dataset.dept) {
          document.getElementById('adm-c-dept').value = btn.dataset.dept;
        }
        const st = btn.dataset.status;
        document.getElementById('adm-c-status').value =
          ['Assigned', 'In progress', 'Resolved', 'Closed'].includes(st) ? st : 'Assigned';
        document.getElementById('adm-c-comment').value = '';
        assignModal.show();
      });
    });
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
                        ${u.roll_number ? `<span class="text-muted">${escapeHtml(u.roll_number)}</span>` : ''}
                      </td>
                      <td><span class="badge text-bg-light border text-uppercase">${escapeHtml(u.role)}</span></td>
                      <td class="small">${escapeHtml(u.department_name || '—')}</td>
                      <td>${u.is_active ? '<span class="badge text-bg-success">Active</span>' : '<span class="badge text-bg-secondary">Inactive</span>'}</td>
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
    } catch (err) {
      showToast(err.message, 'danger');
    }
  });
});
