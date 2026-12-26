import { apiRequest } from '../api.js';
import {
  initLayout,
  escapeHtml,
  formatDate,
  renderSpinner,
  renderEmptyState,
  showToast
} from '../common.js';
import { renderStatCard } from '../charts.js';

let currentUser = null;
let postModal = null;

function getInitials(name) {
  return String(name || 'Campus')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join('')
    .toUpperCase();
}

async function loadNotices() {
  const grid = document.getElementById('notices-grid');
  grid.innerHTML = `<div class="col-12">${renderSpinner('Loading campus notices...')}</div>`;

  const params = new URLSearchParams({
    search: document.getElementById('notice-search').value.trim(),
    category: document.getElementById('notice-category').value,
    limit: '24'
  });

  try {
    const res = await apiRequest(`/notices?${params.toString()}`);
    const items = res.data.items || [];
    const pinnedCount = items.filter((n) => n.isPinned).length;
    const catCount = new Set(items.map((n) => n.category)).size;
    const attachCount = items.filter((n) => n.attachmentUrl).length;
    const kpiRow = document.getElementById('notices-kpi-row');
    if (kpiRow) {
      kpiRow.innerHTML = `
        <div class="col-6 col-xl-3">${renderStatCard({ tone: 'blue', icon: 'bi-megaphone-fill', label: 'Total Notices', value: items.length, sub: 'Matching current view' })}</div>
        <div class="col-6 col-xl-3">${renderStatCard({ tone: 'amber', icon: 'bi-pin-angle-fill', label: 'Pinned Circulars', value: pinnedCount, trendText: 'Priority', trendTone: 'amber', sub: 'Highlighted on home' })}</div>
        <div class="col-6 col-xl-3">${renderStatCard({ tone: 'violet', icon: 'bi-grid-fill', label: 'Categories', value: catCount, sub: 'Departments covered' })}</div>
        <div class="col-6 col-xl-3">${renderStatCard({ tone: 'green', icon: 'bi-paperclip', label: 'With Attachments', value: attachCount, sub: 'PDFs & images' })}</div>
      `;
    }
    document.getElementById('notices-results-label').textContent =
      `${items.length} ${items.length === 1 ? 'notice' : 'notices'} found`;

    if (!items.length) {
      grid.innerHTML = `<div class="col-12">${renderEmptyState({
        icon: 'bi-megaphone',
        title: 'No notices found',
        description: 'Try clearing your search or category filter.'
      })}</div>`;
      return;
    }

    grid.innerHTML = items
      .map((n) => {
        const canDelete = currentUser && (currentUser.role === 'admin' || currentUser.id === n.authorId);
        const authorInitials = getInitials(n.authorName);
        return `
          <div class="col-lg-6">
            <article class="notice-card h-100 ${n.isPinned ? 'is-pinned' : ''}">
              <div class="notice-card-top">
                <span class="notice-category"><i class="bi bi-grid me-1"></i>${escapeHtml(n.category)}</span>
                <div class="notice-card-meta">
                  ${n.isPinned ? '<span class="notice-pinned"><i class="bi bi-pin-angle-fill me-1"></i>Pinned</span>' : ''}
                  <time datetime="${escapeHtml(n.createdAt)}">${formatDate(n.createdAt)}</time>
                </div>
              </div>
              <h2 class="notice-title">${escapeHtml(n.title)}</h2>
              <p class="notice-content">${escapeHtml(n.content)}</p>
              <footer class="notice-card-footer">
                <div class="notice-author">
                  <span class="notice-author-avatar" aria-hidden="true">${escapeHtml(authorInitials)}</span>
                  <span class="notice-author-copy">
                    <span class="notice-author-label">Posted by</span>
                    <strong>${escapeHtml(n.authorName)}</strong>
                  </span>
                </div>
                <div class="notice-card-actions">
                  ${n.attachmentUrl ? `<a href="${escapeHtml(n.attachmentUrl)}" target="_blank" rel="noopener" class="btn btn-sm btn-outline-indigo"><i class="bi bi-paperclip me-1"></i>Open attachment</a>` : ''}
                  ${canDelete ? `<button type="button" class="btn btn-sm btn-outline-danger del-notice-btn" data-id="${n.id}" aria-label="Delete notice"><i class="bi bi-trash"></i></button>` : ''}
                </div>
              </footer>
            </article>
          </div>
        `;
      })
      .join('');

    grid.querySelectorAll('.del-notice-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await apiRequest(`/notices/${btn.dataset.id}`, { method: 'DELETE' });
          showToast('Notice deleted', 'info');
          loadNotices();
        } catch (err) {
          showToast(err.message, 'danger');
        }
      });
    });
  } catch (err) {
    document.getElementById('notices-results-label').textContent = 'Notices could not be loaded';
    grid.innerHTML = `<div class="col-12">${renderEmptyState({
      icon: 'bi-exclamation-triangle',
      title: 'Failed to load notices',
      description: err.message
    })}</div>`;
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  currentUser = await initLayout('notices');
  postModal = new window.bootstrap.Modal(document.getElementById('postNoticeModal'));

  if (currentUser && ['admin', 'faculty'].includes(currentUser.role)) {
    document.getElementById('open-post-notice-btn').classList.remove('d-none');
    if (currentUser.role === 'admin') {
      document.getElementById('pn-pin-wrap').classList.remove('d-none');
    }
  }

  document.getElementById('notices-filter-form').addEventListener('submit', (e) => {
    e.preventDefault();
    loadNotices();
  });

  document.getElementById('clear-notice-filters-btn').addEventListener('click', () => {
    document.getElementById('notice-search').value = '';
    document.getElementById('notice-category').value = '';
    loadNotices();
  });

  document.getElementById('post-notice-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const formData = new FormData();
    formData.append('title', document.getElementById('pn-title').value.trim());
    formData.append('category', document.getElementById('pn-category').value);
    formData.append('content', document.getElementById('pn-content').value.trim());
    formData.append('isPinned', document.getElementById('pn-pinned').checked ? 'true' : 'false');
    const file = document.getElementById('pn-file').files[0];
    if (file) formData.append('attachment', file);

    try {
      const res = await apiRequest('/notices', {
        method: 'POST',
        body: formData,
        isFormData: true
      });
      e.target.reset();
      postModal.hide();
      showToast(res.message, 'success');
      loadNotices();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  });

  loadNotices();
});
