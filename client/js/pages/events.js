import { apiRequest } from '../api.js';
import {
  initLayout,
  escapeHtml,
  formatDateTime,
  renderSpinner,
  renderEmptyState,
  showToast
} from '../common.js';
import { renderStatCard } from '../charts.js';

let currentUser = null;
let createEventModal = null;
let attendeesModal = null;

const GRADIENTS = [
  'linear-gradient(135deg, #2563EB, #4F46E5)',
  'linear-gradient(135deg, #7C3AED, #A78BFA)',
  'linear-gradient(135deg, #10B981, #34D399)',
  'linear-gradient(135deg, #F59E0B, #FB923C)'
];

async function loadEvents() {
  const grid = document.getElementById('events-grid');
  grid.innerHTML = `<div class="col-12">${renderSpinner('Loading campus events...')}</div>`;

  const params = new URLSearchParams({
    search: document.getElementById('ev-search').value.trim(),
    category: document.getElementById('ev-category').value,
    limit: '24'
  });

  try {
    const res = await apiRequest(`/events?${params.toString()}`);
    const items = res.data.items || [];
    const totalRsvps = items.reduce((sum, ev) => sum + (Number(ev.attendeeCount) || 0), 0);
    const myRsvps = items.filter((ev) => ev.isRegistered).length;
    const catCount = new Set(items.map((ev) => ev.category)).size;
    const kpiRow = document.getElementById('events-kpi-row');
    if (kpiRow) {
      kpiRow.innerHTML = `
        <div class="col-6 col-xl-3">${renderStatCard({ tone: 'blue', icon: 'bi-calendar-event-fill', label: 'Campus Events', value: items.length, sub: 'Listed right now' })}</div>
        <div class="col-6 col-xl-3">${renderStatCard({ tone: 'green', icon: 'bi-people-fill', label: 'Total RSVPs', value: totalRsvps, trendText: 'Live', trendTone: 'up', sub: 'Registered students' })}</div>
        <div class="col-6 col-xl-3">${renderStatCard({ tone: 'violet', icon: 'bi-bookmark-check-fill', label: 'Your RSVPs', value: myRsvps, sub: 'Events you joined' })}</div>
        <div class="col-6 col-xl-3">${renderStatCard({ tone: 'amber', icon: 'bi-tags-fill', label: 'Categories', value: catCount, sub: 'Tracks & clubs' })}</div>
      `;
    }

    if (!items.length) {
      grid.innerHTML = `<div class="col-12">${renderEmptyState({
        icon: 'bi-calendar-event',
        title: 'No events found',
        description: 'Check back soon or adjust your category filter.'
      })}</div>`;
      return;
    }

    grid.innerHTML = items
      .map((ev, idx) => {
        const bannerHtml = ev.bannerUrl
          ? `<img src="${escapeHtml(ev.bannerUrl)}" alt="${escapeHtml(ev.title)}" class="item-thumb">`
          : `<div class="event-banner-placeholder rounded-top-4" style="background: ${GRADIENTS[idx % GRADIENTS.length]};"><i class="bi bi-calendar2-week" aria-hidden="true"></i></div>`;

        const capacityText = ev.maxCapacity > 0
          ? `${ev.attendeeCount} / ${ev.maxCapacity} seats`
          : `${ev.attendeeCount} attending`;

        return `
          <div class="col-md-6 col-lg-4">
            <article class="cc-card cc-card-hover h-100 d-flex flex-column overflow-hidden">
              ${bannerHtml}
              <div class="p-4 d-flex flex-column flex-grow-1">
                <div class="d-flex justify-content-between align-items-center mb-2">
                  <span class="badge rounded-pill text-bg-light border">${escapeHtml(ev.category)}</span>
                  <span class="small fw-semibold" style="color: var(--cc-teal-dark);">${escapeHtml(capacityText)}</span>
                </div>
                <h2 class="h5 fw-bold mb-2">${escapeHtml(ev.title)}</h2>
                <p class="small text-muted flex-grow-1 mb-3">${escapeHtml(ev.description)}</p>
                <div class="small text-muted mb-3 d-grid gap-1">
                  <div><i class="bi bi-clock me-1"></i>${formatDateTime(ev.eventDate)}</div>
                  <div><i class="bi bi-geo-alt me-1"></i>${escapeHtml(ev.venue)}</div>
                </div>
                <div class="d-flex gap-2">
                  <button type="button" class="btn btn-sm flex-grow-1 ${ev.isRegistered ? 'btn-outline-danger' : 'btn-indigo'} rsvp-btn" data-id="${ev.id}" data-registered="${ev.isRegistered ? '1' : '0'}">
                    ${ev.isRegistered ? '<i class="bi bi-x-circle me-1"></i>Cancel RSVP' : '<i class="bi bi-check2-circle me-1"></i>RSVP Now'}
                  </button>
                  ${
                    currentUser && currentUser.role === 'admin'
                      ? `<button type="button" class="btn btn-sm btn-outline-indigo view-attendees-btn" data-id="${ev.id}" data-title="${escapeHtml(ev.title)}" title="View Attendees"><i class="bi bi-people"></i></button>`
                      : ''
                  }
                </div>
              </div>
            </article>
          </div>
        `;
      })
      .join('');

    grid.querySelectorAll('.rsvp-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!currentUser) {
          window.location.href = `/login.html?next=/events.html`;
          return;
        }
        const nextStatus = btn.dataset.registered === '1' ? 'cancelled' : 'attending';
        try {
          const res = await apiRequest(`/events/${btn.dataset.id}/rsvp`, {
            method: 'POST',
            body: { status: nextStatus }
          });
          showToast(res.message, 'success');
          loadEvents();
        } catch (err) {
          showToast(err.message, 'danger');
        }
      });
    });

    grid.querySelectorAll('.view-attendees-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        document.getElementById('attendeesModalTitle').textContent = `Attendees — ${btn.dataset.title}`;
        const body = document.getElementById('attendees-list-body');
        body.innerHTML = renderSpinner('Loading attendees...');
        attendeesModal.show();
        try {
          const res = await apiRequest(`/events/${btn.dataset.id}/attendees`);
          const list = res.data.attendees || [];
          if (!list.length) {
            body.innerHTML = '<p class="text-muted mb-0">No students have registered for this event yet.</p>';
          } else {
            body.innerHTML = `
              <div class="table-responsive">
                <table class="table table-sm align-middle mb-0">
                  <thead><tr><th>Name</th><th>Roll No</th><th>Email</th><th>Department</th></tr></thead>
                  <tbody>
                    ${list
                      .map(
                        (a) => `<tr><td class="fw-semibold">${escapeHtml(a.full_name)}</td><td>${escapeHtml(a.roll_number || '—')}</td><td>${escapeHtml(a.email)}</td><td>${escapeHtml(a.department_name || '—')}</td></tr>`
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>
            `;
          }
        } catch (err) {
          body.innerHTML = `<p class="text-danger mb-0">${escapeHtml(err.message)}</p>`;
        }
      });
    });
  } catch (err) {
    grid.innerHTML = `<div class="col-12">${renderEmptyState({
      icon: 'bi-exclamation-triangle',
      title: 'Unable to load events',
      description: err.message
    })}</div>`;
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  currentUser = await initLayout('events');
  createEventModal = new window.bootstrap.Modal(document.getElementById('createEventModal'));
  attendeesModal = new window.bootstrap.Modal(document.getElementById('attendeesModal'));

  if (currentUser && currentUser.role === 'admin') {
    document.getElementById('open-create-event-btn').classList.remove('d-none');
  }

  document.getElementById('events-filter-form').addEventListener('submit', (e) => {
    e.preventDefault();
    loadEvents();
  });

  document.getElementById('create-event-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const formData = new FormData();
    formData.append('title', document.getElementById('ce-title').value.trim());
    formData.append('category', document.getElementById('ce-category').value);
    formData.append('eventDate', document.getElementById('ce-date').value);
    formData.append('venue', document.getElementById('ce-venue').value.trim());
    formData.append('maxCapacity', document.getElementById('ce-capacity').value || '0');
    formData.append('description', document.getElementById('ce-desc').value.trim());
    const banner = document.getElementById('ce-banner').files[0];
    if (banner) formData.append('banner', banner);

    try {
      const res = await apiRequest('/events', {
        method: 'POST',
        body: formData,
        isFormData: true
      });
      e.target.reset();
      createEventModal.hide();
      showToast(res.message, 'success');
      loadEvents();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  });

  loadEvents();
});
