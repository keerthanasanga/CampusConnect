import { apiRequest } from './api.js';

let currentUserCache = null;

function applyTheme(theme) {
  const normalized = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', normalized);
  document.documentElement.setAttribute('data-bs-theme', normalized);
  try {
    localStorage.setItem('cc-theme', normalized);
  } catch {
    // Ignore storage errors (private mode, etc.)
  }
  const btn = document.getElementById('cc-theme-toggle');
  if (btn) {
    const isDark = normalized === 'dark';
    btn.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
    btn.setAttribute('title', isDark ? 'Light mode' : 'Dark mode');
    btn.innerHTML = `<i class="bi ${isDark ? 'bi-sun-fill' : 'bi-moon-stars-fill'}" aria-hidden="true"></i>`;
  }
}

function initTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem('cc-theme');
  } catch {
    saved = null;
  }
  if (!saved && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    saved = 'dark';
  }
  applyTheme(saved || 'light');
}

initTheme();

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

function mountCommandPalette(navItems, user) {
  const commands = [
    ...navItems.map((item) => ({ ...item, icon: 'bi-arrow-right-short' })),
    ...(user
      ? [
          {
            label: 'My Dashboard',
            href: getDashboardUrlForRole(user.role),
            icon: 'bi-grid'
          },
          { label: 'Profile & Security', href: '/profile.html', icon: 'bi-person' }
        ]
      : [
          { label: 'Sign in', href: '/login.html', icon: 'bi-box-arrow-in-right' },
          { label: 'Create an account', href: '/register.html', icon: 'bi-person-plus' }
        ])
  ];

  let backdrop = document.getElementById('cc-command-palette');
  if (!backdrop) {
    backdrop = document.createElement('div');
    backdrop.id = 'cc-command-palette';
    backdrop.className = 'cc-cmd-backdrop';
    backdrop.hidden = true;
    backdrop.innerHTML = `
      <section class="cc-cmd-dialog" role="dialog" aria-modal="true" aria-labelledby="cc-cmd-title">
        <div class="cc-cmd-input-row">
          <i class="bi bi-search text-muted" aria-hidden="true"></i>
          <label id="cc-cmd-title" class="visually-hidden" for="cc-cmd-input">Search campus pages</label>
          <input id="cc-cmd-input" class="cc-cmd-input" type="search" placeholder="Search pages and actions..." autocomplete="off">
          <button type="button" class="btn-close" data-command-close aria-label="Close quick navigation"></button>
        </div>
        <div id="cc-cmd-results" class="cc-cmd-list" role="listbox" aria-label="Navigation results"></div>
        <div class="cc-cmd-footer"><span>Navigate campus in fewer clicks</span><span><kbd>↑</kbd> <kbd>↓</kbd> to move · <kbd>Enter</kbd> to open · <kbd>Esc</kbd> to close</span></div>
      </section>
    `;
    document.body.appendChild(backdrop);
  }

  const input = backdrop.querySelector('#cc-cmd-input');
  const results = backdrop.querySelector('#cc-cmd-results');
  const trigger = document.getElementById('cc-command-open');
  let activeIndex = 0;
  let visibleCommands = commands;

  const renderResults = () => {
    const query = input.value.trim().toLocaleLowerCase();
    visibleCommands = commands.filter((command) => command.label.toLocaleLowerCase().includes(query));
    activeIndex = visibleCommands.length ? Math.min(activeIndex, visibleCommands.length - 1) : -1;
    results.innerHTML = visibleCommands.length
      ? `<div class="cc-cmd-group-label">Campus Connect</div>${visibleCommands
          .map(
            (command, index) => `
              <button type="button" class="cc-cmd-item ${index === activeIndex ? 'is-active' : ''}" role="option" aria-selected="${index === activeIndex}" data-command-index="${index}">
                <i class="bi ${command.icon}" aria-hidden="true"></i><span>${escapeHtml(command.label)}</span>
                <span class="cc-cmd-hint">${escapeHtml(command.href)}</span>
              </button>
            `
          )
          .join('')}`
      : '<p class="small text-muted text-center my-3">No matching pages. Try another search.</p>';
  };

  const close = () => {
    backdrop.hidden = true;
    document.removeEventListener('keydown', handleGlobalShortcut);
    if (trigger) trigger.focus();
  };

  const open = () => {
    backdrop.hidden = false;
    input.value = '';
    activeIndex = 0;
    renderResults();
    input.focus();
    document.addEventListener('keydown', handleGlobalShortcut);
  };

  const handleGlobalShortcut = (event) => {
    if (event.key === 'Escape') {
      close();
      return;
    }

    if (event.key === 'Tab') {
      const focusable = [input, ...results.querySelectorAll('button[data-command-index]'), backdrop.querySelector('[data-command-close]')];
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
      return;
    }

    if (event.target !== input) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!visibleCommands.length) return;
      event.preventDefault();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      activeIndex = (activeIndex + direction + visibleCommands.length) % visibleCommands.length;
      renderResults();
    } else if (event.key === 'Enter' && activeIndex >= 0) {
      window.location.href = visibleCommands[activeIndex].href;
    }
  };

  input.addEventListener('input', () => {
    activeIndex = 0;
    renderResults();
  });
  results.addEventListener('click', (event) => {
    const button = event.target.closest('[data-command-index]');
    if (button) window.location.href = visibleCommands[Number(button.dataset.commandIndex)].href;
  });
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop || event.target.closest('[data-command-close]')) close();
  });

  if (trigger) trigger.addEventListener('click', open);
  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      open();
    }
  });
}

function brandLogoHtml() {
  return `
    <span class="cc-logo" aria-hidden="true">
      <svg class="cc-logo-cap" viewBox="0 0 64 40" focusable="false">
        <polygon points="32,2 62,14 32,26 2,14" fill="currentColor"></polygon>
        <path d="M16 18v8c6 7 26 7 32 0v-8" fill="currentColor"></path>
        <path d="M34 14v16" stroke="#F5C451" stroke-width="2" stroke-linecap="round"></path>
        <circle cx="34" cy="32" r="2.4" fill="#F5C451"></circle>
      </svg>
      <span class="cc-logo-lockup">
        <span class="cc-logo-c">C</span>
        <span class="cc-logo-stack"><span>AMPUS</span><span>ONNECT</span></span>
      </span>
    </span>
  `;
}

export async function initLayout(activeKey = '') {
  const headerSlot = document.getElementById('app-navbar');
  const footerSlot = document.getElementById('app-footer');

  const user = await getCurrentUser();
  const isWorkspaceDashboard = Boolean(document.querySelector('.workspace-shell'));

  if (headerSlot) {
    const dashboardHref = user ? getDashboardUrlForRole(user.role) : '/login.html';
    const navItems = [
      { key: 'home', label: isWorkspaceDashboard ? 'Dashboard' : 'Home', href: isWorkspaceDashboard ? dashboardHref : '/index.html' },
      ...(!isWorkspaceDashboard && user ? [{ key: 'dashboard', label: 'Dashboard', href: dashboardHref }] : []),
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

    const currentTheme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    const themeToggleHtml = `
      <button type="button" id="cc-theme-toggle" class="cc-theme-toggle" aria-label="${currentTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}" title="${currentTheme === 'dark' ? 'Light mode' : 'Dark mode'}">
        <i class="bi ${currentTheme === 'dark' ? 'bi-sun-fill' : 'bi-moon-stars-fill'}" aria-hidden="true"></i>
      </button>
    `;

    const authHtml = user
      ? `
        <div class="d-flex align-items-center gap-2 mt-2 mt-lg-0">
          ${themeToggleHtml}
          <button type="button" id="cc-command-open" class="cc-nav-search-btn" aria-label="Search campus pages" aria-keyshortcuts="Control+K Meta+K">
            <i class="bi bi-search" aria-hidden="true"></i><span>Quick find</span><span class="cc-cmd-hint">Ctrl K</span>
          </button>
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
          ${themeToggleHtml}
          <button type="button" id="cc-command-open" class="cc-nav-search-btn" aria-label="Search campus pages" aria-keyshortcuts="Control+K Meta+K">
            <i class="bi bi-search" aria-hidden="true"></i><span>Quick find</span><span class="cc-cmd-hint">Ctrl K</span>
          </button>
          <a href="/login.html" class="btn btn-sm btn-outline-indigo">Sign in</a>
          <a href="/register.html" class="btn btn-sm btn-amber">Register</a>
        </div>
      `;

    headerSlot.innerHTML = `
      <a class="skip-link" href="#main-content">Skip to main content</a>
      <nav class="navbar navbar-expand-lg sticky-top cc-navbar ${isWorkspaceDashboard ? 'cc-navbar-dashboard' : ''}" aria-label="Primary navigation">
        <div class="container">
          ${isWorkspaceDashboard ? '' : '<button class="navbar-toggler border-0 cc-site-menu-trigger" type="button" aria-controls="ccNavbarNav" aria-expanded="false" aria-label="Open navigation menu"><span class="navbar-toggler-icon"></span></button>'}
          <a class="cc-brand" href="${isWorkspaceDashboard ? dashboardHref : '/index.html'}" aria-label="${isWorkspaceDashboard ? 'Campus Connect dashboard' : 'Campus Connect home'}">
            ${brandLogoHtml()}
          </a>
          ${isWorkspaceDashboard ? '<button class="cc-dashboard-menu-btn d-lg-none" type="button" data-workspace-menu-toggle aria-label="Open dashboard navigation" aria-expanded="false"><i class="bi bi-list" aria-hidden="true"></i></button>' : ''}
          ${user ? `
          <div class="cc-mobile-account d-lg-none">
            <a class="cc-mobile-account-btn" href="/profile.html" aria-label="Profile" title="Profile"><i class="bi bi-person-circle" aria-hidden="true"></i></a>
            <button type="button" class="cc-mobile-account-btn cc-mobile-logout-btn" aria-label="Log out"><i class="bi bi-box-arrow-right" aria-hidden="true"></i><span>Log out</span></button>
          </div>` : ''}
          ${!user ? '<a class="cc-mobile-signin d-lg-none" href="/login.html">Sign in</a>' : ''}
          <div class="collapse navbar-collapse" id="ccNavbarNav">
            <ul class="navbar-nav mx-auto mb-2 mb-lg-0 gap-lg-1">
              ${linksHtml}
            </ul>
            ${authHtml}
          </div>
        </div>
        ${isWorkspaceDashboard ? '' : '<button class="cc-site-nav-backdrop" type="button" data-site-nav-backdrop aria-label="Close navigation menu"></button>'}
      </nav>
    `;

    mountCommandPalette(navItems, user);

    const themeBtn = document.getElementById('cc-theme-toggle');
    if (themeBtn) {
      themeBtn.addEventListener('click', () => {
        const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        applyTheme(next);
      });
    }

    const handleLogout = async () => {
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
    };
    document.querySelectorAll('#cc-logout-btn, .cc-mobile-logout-btn').forEach((logoutBtn) => {
      logoutBtn.addEventListener('click', async () => {
        await handleLogout();
      });
    });
  }

  document.querySelectorAll('[data-workspace-menu-toggle]').forEach((toggle) => {
    const sidebar = toggle.closest('.workspace-sidebar');
    const drawer = document.querySelector('.workspace-sidebar');
    if (!sidebar && !drawer) return;
    toggle.addEventListener('click', () => {
      const isOpen = drawer.classList.toggle('is-open');
      document.body.classList.toggle('dashboard-drawer-open', isOpen);
      document.querySelectorAll('[data-workspace-menu-toggle]').forEach((button) => {
        button.setAttribute('aria-expanded', String(isOpen));
        if (button.classList.contains('cc-dashboard-menu-btn')) {
          button.setAttribute('aria-label', isOpen ? 'Close dashboard navigation' : 'Open dashboard navigation');
          button.innerHTML = `<i class="bi ${isOpen ? 'bi-x-lg' : 'bi-list'}" aria-hidden="true"></i>`;
        }
      });
    });
  });

  const siteNav = document.querySelector('.cc-navbar:not(.cc-navbar-dashboard)');
  const siteNavTrigger = document.querySelector('.cc-site-menu-trigger');
  const closeSiteNav = () => {
    if (!siteNav || !siteNavTrigger) return;
    siteNav.classList.remove('cc-mobile-nav-open');
    siteNavTrigger.setAttribute('aria-expanded', 'false');
    siteNavTrigger.setAttribute('aria-label', 'Open navigation menu');
    siteNavTrigger.innerHTML = '<span class="navbar-toggler-icon"></span>';
    document.body.classList.remove('dashboard-drawer-open');
  };
  if (siteNav && siteNavTrigger) {
    siteNavTrigger.addEventListener('click', () => {
      const isOpen = siteNav.classList.toggle('cc-mobile-nav-open');
      siteNavTrigger.setAttribute('aria-expanded', String(isOpen));
      siteNavTrigger.setAttribute('aria-label', isOpen ? 'Close navigation menu' : 'Open navigation menu');
      siteNavTrigger.innerHTML = `<i class="bi ${isOpen ? 'bi-x-lg' : 'bi-list'}" aria-hidden="true"></i>`;
      document.body.classList.toggle('dashboard-drawer-open', isOpen);
    });
    siteNav.querySelector('[data-site-nav-backdrop]')?.addEventListener('click', closeSiteNav);
    siteNav.querySelectorAll('#ccNavbarNav a').forEach((link) => link.addEventListener('click', closeSiteNav));
  }

  const workspaceSidebar = document.querySelector('.workspace-sidebar');
  const closeWorkspaceDrawer = () => {
    if (!workspaceSidebar) return;
    workspaceSidebar.classList.remove('is-open');
    document.body.classList.remove('dashboard-drawer-open');
    document.querySelectorAll('[data-workspace-menu-toggle]').forEach((button) => {
      button.setAttribute('aria-expanded', 'false');
      if (button.classList.contains('cc-dashboard-menu-btn')) {
        button.setAttribute('aria-label', 'Open dashboard navigation');
        button.innerHTML = '<i class="bi bi-list" aria-hidden="true"></i>';
      }
    });
  };
  document.querySelectorAll('[data-workspace-menu-backdrop]').forEach((backdrop) => backdrop.addEventListener('click', closeWorkspaceDrawer));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeWorkspaceDrawer();
      closeSiteNav();
    }
  });
  if (workspaceSidebar) {
    workspaceSidebar.addEventListener('click', (event) => {
      if (event.target.closest('a, .sidebar-link') && !event.target.closest('[data-workspace-menu-toggle]')) closeWorkspaceDrawer();
    });
  }

  if (footerSlot) {
    footerSlot.innerHTML = `
      <footer class="cc-footer py-5">
        <div class="container">
          <div class="row g-4">
            <div class="col-lg-4">
              <div class="d-flex align-items-center gap-2 mb-3">
                ${brandLogoHtml()}
              </div>
              <p class="small mb-3">
                Crestview Institute of Technology's unified campus studio — built for transparent grievance resolution, notices, events, lost &amp; found, and student feedback.
              </p>
              <span class="cc-footer-pill">
                <i class="bi bi-shield-check" aria-hidden="true"></i>
                Zero-Identity Anonymous Mode
              </span>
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
