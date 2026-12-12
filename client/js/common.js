import { apiRequest } from './api.js';

let currentUserCache = null;

export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatDate(dateStr) {
  if (!dateStr) return '—';
  const normalized = dateStr.includes('T') ? dateStr : dateStr.replace(' ', 'T') + (dateStr.length <= 10 ? '' : 'Z');
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
}

export function formatDateTime(dateStr) {
  if (!dateStr) return '—';
  const normalized = dateStr.includes('T') ? dateStr : dateStr.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function getStatusBadge(status) {
  const map = {
    Received: { cls: 'status-received', icon: 'bi-inbox' },
    Assigned: { cls: 'status-assigned', icon: 'bi-person-check' },
    'In progress': { cls: 'status-in-progress', icon: 'bi-gear-wide-connected' },
    Resolved: { cls: 'status-resolved', icon: 'bi-check2-circle' },
    Closed: { cls: 'status-closed', icon: 'bi-lock' }
  };
  const meta = map[status] || { cls: 'status-received', icon: 'bi-dot' };
  return `<span class="badge-status ${meta.cls}"><i class="bi ${meta.icon}" aria-hidden="true"></i> ${escapeHtml(status)}</span>`;
}

export function getUrgencyBadge(urgency) {
  const map = {
    Low: 'urgency-low',
    Medium: 'urgency-medium',
    High: 'urgency-high'
  };
  return `<span class="badge-status ${map[urgency] || 'urgency-low'}">${escapeHtml(urgency)}</span>`;
}

export function getDashboardUrlForRole(role) {
  if (role === 'admin') return '/admin-dashboard.html';
  if (role === 'faculty') return '/faculty-dashboard.html';
  return '/student-dashboard.html';
}

export function showToast(message, type = 'success') {
  let container = document.getElementById('cc-toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'cc-toast-container';
    container.className = 'toast-container position-fixed bottom-0 end-0 p-3';
    container.style.zIndex = '1100';
    document.body.appendChild(container);
  }

  const bgMap = {
    success: 'text-bg-success',
    danger: 'text-bg-danger',
    warning: 'text-bg-warning',
    info: 'text-bg-primary'
  };
  const iconMap = {
    success: 'bi-check-circle-fill',
    danger: 'bi-exclamation-triangle-fill',
    warning: 'bi-exclamation-circle-fill',
    info: 'bi-info-circle-fill'
  };

  const toastEl = document.createElement('div');
  toastEl.className = `toast align-items-center border-0 ${bgMap[type] || 'text-bg-dark'}`;
  toastEl.setAttribute('role', 'status');
  toastEl.setAttribute('aria-live', 'polite');
  toastEl.innerHTML = `
    <div class="d-flex">
      <div class="toast-body d-flex align-items-center gap-2">
        <i class="bi ${iconMap[type] || 'bi-info-circle'}" aria-hidden="true"></i>
        <span>${escapeHtml(message)}</span>
      </div>
      <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Close notification"></button>
    </div>
  `;
  container.appendChild(toastEl);

  if (window.bootstrap && window.bootstrap.Toast) {
    const toast = new window.bootstrap.Toast(toastEl, { delay: 4200 });
    toast.show();
    toastEl.addEventListener('hidden.bs.toast', () => toastEl.remove());
  } else {
    setTimeout(() => toastEl.remove(), 4200);
  }
}

export function renderSpinner(label = 'Loading...') {
  return `
    <div class="text-center py-5" role="status" aria-live="polite">
      <div class="spinner-border text-primary" style="color: var(--cc-indigo) !important;" aria-hidden="true"></div>
      <p class="text-muted mt-2 mb-0">${escapeHtml(label)}</p>
    </div>
  `;
}

export function renderEmptyState({ icon = 'bi-inbox', title, description, actionHtml = '' }) {
  return `
    <div class="empty-state">
      <div class="empty-state-icon"><i class="bi ${icon}" aria-hidden="true"></i></div>
      <h3 class="h5 fw-bold mb-1">${escapeHtml(title)}</h3>
      <p class="text-muted mb-3 mx-auto" style="max-width: 440px;">${escapeHtml(description)}</p>
      ${actionHtml}
    </div>
  `;
}

export async function getCurrentUser({ force = false } = {}) {
  if (currentUserCache !== null && !force) return currentUserCache;
  try {
    const res = await apiRequest('/auth/me');
    currentUserCache = res.data.user;
    return currentUserCache;
  } catch {
    currentUserCache = null;
    return null;
  }
}

export async function requireAuth(allowedRoles = null) {
  const user = await getCurrentUser({ force: true });
  if (!user) {
    const next = encodeURIComponent(window.location.pathname + window.location.search);
    window.location.href = `/login.html?next=${next}`;
    return null;
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    showToast('You do not have permission to view that page.', 'danger');
    setTimeout(() => {
      window.location.href = getDashboardUrlForRole(user.role);
    }, 600);
    return null;
  }
  return user;
}

export function initScrollReveal() {
  const elements = document.querySelectorAll('.reveal');
  if (!elements.length) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) {
    elements.forEach((el) => el.classList.add('is-visible'));
    return;
  }
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.1 }
  );
  elements.forEach((el) => observer.observe(el));
}

export function animateCounter(el, targetValue, duration = 1000) {
  const target = Number(targetValue) || 0;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    el.textContent = target;
    return;
  }
  const startTime = performance.now();
  function tick(now) {
    const progress = Math.min(1, (now - startTime) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    el.textContent = Math.round(target * eased);
    if (progress < 1) {
      requestAnimationFrame(tick);
    } else {
      el.textContent = target;
    }
  }
  requestAnimationFrame(tick);
}

export async function initLayout(activeKey = '') {
  const headerSlot = document.getElementById('app-navbar');
  const footerSlot = document.getElementById('app-footer');

  const user = await getCurrentUser();

  if (headerSlot) {
    const navItems = [
      { key: 'home', label: 'Home', href: '/index.html' },
      { key: 'submit', label: 'Submit Complaint', href: '/submit-complaint.html' },
      { key: 'track', label: 'Track', href: '/track.html' },
      { key: 'notices', label: 'Notices', href: '/notices.html' },
      { key: 'events', label: 'Events', href: '/events.html' },
      { key: 'lost-found', label: 'Lost & Found', href: '/lost-found.html' },
      { key: 'polls', label: 'Polls', href: '/polls.html' }
    ];

    const linksHtml = navItems
      .map(
        (item) => `
          <li class="nav-item">
            <a class="nav-link cc-nav-link ${activeKey === item.key ? 'active' : ''}" href="${item.href}">${item.label}</a>
          </li>
        `
      )
      .join('');

    const authHtml = user
      ? `
        <div class="d-flex align-items-center gap-2 mt-2 mt-lg-0">
          <a href="${getDashboardUrlForRole(user.role)}" class="btn btn-sm btn-outline-indigo">
            <i class="bi bi-speedometer2 me-1" aria-hidden="true"></i>Dashboard
          </a>
          <div class="dropdown">
            <button class="btn btn-sm btn-indigo dropdown-toggle d-inline-flex align-items-center gap-1" type="button" data-bs-toggle="dropdown" aria-expanded="false">
              <i class="bi bi-person-circle" aria-hidden="true"></i>
              <span>${escapeHtml(user.full_name.split(' ')[0])}</span>
            </button>
            <ul class="dropdown-menu dropdown-menu-end shadow-sm">
              <li class="px-3 py-2 small text-muted border-bottom">
                <div class="fw-bold text-dark">${escapeHtml(user.full_name)}</div>
                <span class="text-uppercase">${escapeHtml(user.role)}</span>
              </li>
              <li><a class="dropdown-item" href="/profile.html"><i class="bi bi-person me-2"></i>Profile &amp; Security</a></li>
              <li><a class="dropdown-item" href="${getDashboardUrlForRole(user.role)}"><i class="bi bi-grid me-2"></i>My Dashboard</a></li>
              <li><hr class="dropdown-divider"></li>
              <li><button class="dropdown-item text-danger" id="cc-logout-btn" type="button"><i class="bi bi-box-arrow-right me-2"></i>Log out</button></li>
            </ul>
          </div>
        </div>
      `
      : `
        <div class="d-flex align-items-center gap-2 mt-2 mt-lg-0">
          <a href="/login.html" class="btn btn-sm btn-outline-indigo">Sign in</a>
          <a href="/register.html" class="btn btn-sm btn-amber">Register</a>
        </div>
      `;

    headerSlot.innerHTML = `
      <a class="skip-link" href="#main-content">Skip to main content</a>
      <nav class="navbar navbar-expand-lg sticky-top cc-navbar" aria-label="Primary navigation">
        <div class="container">
          <a class="cc-brand" href="/index.html">
            <span class="cc-brand-badge"><i class="bi bi-chat-square-heart-fill" aria-hidden="true"></i></span>
            <span>Campus<span style="color: var(--cc-teal);">Connect</span></span>
          </a>
          <button class="navbar-toggler border-0" type="button" data-bs-toggle="collapse" data-bs-target="#ccNavbarNav" aria-controls="ccNavbarNav" aria-expanded="false" aria-label="Toggle navigation menu">
            <span class="navbar-toggler-icon"></span>
          </button>
          <div class="collapse navbar-collapse" id="ccNavbarNav">
            <ul class="navbar-nav mx-auto mb-2 mb-lg-0 gap-lg-1">
              ${linksHtml}
            </ul>
            ${authHtml}
          </div>
        </div>
      </nav>
    `;

    const logoutBtn = document.getElementById('cc-logout-btn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', async () => {
        try {
          await apiRequest('/auth/logout', { method: 'POST' });
          currentUserCache = null;
          showToast('Logged out successfully', 'info');
          setTimeout(() => {
            window.location.href = '/index.html';
          }, 350);
        } catch (err) {
          showToast(err.message, 'danger');
        }
      });
    }
  }

  if (footerSlot) {
    footerSlot.innerHTML = `
      <footer class="cc-footer py-5">
        <div class="container">
          <div class="row g-4">
            <div class="col-lg-4">
              <div class="d-flex align-items-center gap-2 mb-3">
                <span class="cc-brand-badge"><i class="bi bi-chat-square-heart-fill" aria-hidden="true"></i></span>
                <span class="fs-5 fw-bold text-white font-display">Campus Connect &bull; VoiceBox</span>
              </div>
              <p class="small mb-2">
                Crestview Institute of Technology's unified campus communication portal — built for transparent grievance resolution, notices, events, lost &amp; found, and student feedback.
              </p>
            </div>
            <div class="col-6 col-lg-2">
              <h2 class="h6 text-white fw-bold mb-3">VoiceBox</h2>
              <ul class="list-unstyled small d-grid gap-2">
                <li><a href="/submit-complaint.html">Submit Complaint</a></li>
                <li><a href="/track.html">Track Status</a></li>
                <li><a href="/student-dashboard.html">Student Dashboard</a></li>
              </ul>
            </div>
            <div class="col-6 col-lg-3">
              <h2 class="h6 text-white fw-bold mb-3">Campus Hub</h2>
              <ul class="list-unstyled small d-grid gap-2">
                <li><a href="/notices.html">Notices &amp; Circulars</a></li>
                <li><a href="/events.html">Campus Events &amp; RSVPs</a></li>
                <li><a href="/lost-found.html">Lost &amp; Found Board</a></li>
                <li><a href="/polls.html">Student Polls</a></li>
              </ul>
            </div>
            <div class="col-lg-3">
              <h2 class="h6 text-white fw-bold mb-3">Portals</h2>
              <ul class="list-unstyled small d-grid gap-2">
                <li><a href="/faculty-dashboard.html">Faculty / Dept Head Portal</a></li>
                <li><a href="/admin-dashboard.html">Admin Control Center</a></li>
                <li><a href="/profile.html">Account &amp; Security</a></li>
              </ul>
            </div>
          </div>
          <hr class="border-light opacity-10 my-4">
          <div class="d-flex flex-column flex-sm-row justify-content-between align-items-center gap-2 small">
            <span>&copy; 2026 Crestview Institute of Technology &mdash; Campus Connect</span>
            <span>Anonymous VoiceBox submissions never store student identity.</span>
          </div>
        </div>
      </footer>
    `;
  }

  initScrollReveal();
  return user;
}
