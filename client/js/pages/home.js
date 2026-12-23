import { apiRequest } from '../api.js';
import { initLayout, escapeHtml, formatDate, formatDateTime, animateCounter, renderEmptyState } from '../common.js';

const TOPIC_CARDS = [
  {
    name: 'Academics',
    icon: 'bi-mortarboard-fill',
    gradient: 'linear-gradient(135deg, #173B67 0%, #2865A3 100%)',
    desc: 'Lectures, lab equipment, exam timetables, and syllabus feedback.'
  },
  {
    name: 'Infrastructure',
    icon: 'bi-building-fill-gear',
    gradient: 'linear-gradient(135deg, #247FA8 0%, #35A8D4 100%)',
    desc: 'Wi-Fi connectivity, projectors, ACs, classrooms, and restrooms.'
  },
  {
    name: 'Hostel',
    icon: 'bi-houses-fill',
    gradient: 'linear-gradient(135deg, #D99B22 0%, #F6C453 100%)',
    desc: 'Dormitory plumbing, solar water heaters, laundry, and reading rooms.'
  },
  {
    name: 'Canteen',
    icon: 'bi-cup-hot-fill',
    gradient: 'linear-gradient(135deg, #C85049 0%, #E86F63 100%)',
    desc: 'Mess food quality, hygiene, water filters, and allergen labels.'
  },
  {
    name: 'Transport',
    icon: 'bi-bus-front-fill',
    gradient: 'linear-gradient(135deg, #2C5364 0%, #35A8D4 100%)',
    desc: 'Shuttle routes, punctuality, evening buses, and campus parking.'
  },
  {
    name: 'Safety and conduct',
    icon: 'bi-shield-check',
    gradient: 'linear-gradient(135deg, #2865A3 0%, #5B9BC8 100%)',
    desc: 'Campus lighting, gate security, anti-ragging cell, and conduct.'
  },
  {
    name: 'Other',
    icon: 'bi-chat-dots-fill',
    gradient: 'linear-gradient(135deg, #495D73 0%, #8098AE 100%)',
    desc: 'General suggestions, campus amenities, and miscellaneous requests.'
  }
];

function startTypingHeadline() {
  const target = document.getElementById('typing-headline');
  if (!target) return;
  const phrases = [
    'Voice every campus concern.',
    'Track resolutions transparently.',
    'Stay anonymous when it matters.'
  ];
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    target.textContent = phrases[0];
    return;
  }

  let phraseIdx = 0;
  let charIdx = phrases[0].length;
  let deleting = false;

  function step() {
    const current = phrases[phraseIdx];
    if (!deleting) {
      charIdx++;
      target.textContent = current.slice(0, charIdx);
      if (charIdx >= current.length) {
        deleting = true;
        setTimeout(step, 1800);
        return;
      }
      setTimeout(step, 55);
    } else {
      charIdx--;
      target.textContent = current.slice(0, charIdx);
      if (charIdx <= 0) {
        deleting = false;
        phraseIdx = (phraseIdx + 1) % phrases.length;
        setTimeout(step, 350);
        return;
      }
      setTimeout(step, 32);
    }
  }

  setTimeout(() => {
    deleting = true;
    step();
  }, 1900);
}

function renderTopicCards() {
  const grid = document.getElementById('topics-grid');
  if (!grid) return;

  grid.innerHTML = TOPIC_CARDS.map(
    (t) => `
      <div class="col-12 col-sm-6 col-lg-3 reveal is-visible">
        <a href="/submit-complaint.html?topic=${encodeURIComponent(t.name)}" class="topic-card">
          <div class="topic-visual-wrap">
            <div class="topic-visual" style="background: ${t.gradient};">
              <div class="topic-icon-orb">
                <i class="bi ${t.icon}" aria-hidden="true"></i>
              </div>
            </div>
          </div>
          <div class="p-3">
            <h3 class="h5 fw-bold mb-1">${escapeHtml(t.name)}</h3>
            <p class="small text-muted mb-2">${escapeHtml(t.desc)}</p>
            <span class="small fw-bold" style="color: var(--cc-teal-dark);">Submit under ${escapeHtml(t.name)} &rarr;</span>
          </div>
        </a>
      </div>
    `
  ).join('');
}

async function loadOverview() {
  try {
    const res = await apiRequest('/public/overview');
    const data = res.data;

    const collegeEl = document.getElementById('hero-college-name');
    if (collegeEl && data.collegeName) {
      collegeEl.textContent = data.collegeName;
    }

    animateCounter(document.getElementById('stat-resolved'), data.stats.complaintsResolved);
    animateCounter(document.getElementById('stat-students'), data.stats.activeStudents);
    animateCounter(document.getElementById('stat-departments'), data.stats.departmentsCount);
    animateCounter(document.getElementById('stat-returned'), data.stats.itemsReturned);

    const noticesEl = document.getElementById('pinned-notices-list');
    if (noticesEl) {
      if (!data.pinnedNotices.length) {
        noticesEl.innerHTML = renderEmptyState({
          icon: 'bi-megaphone',
          title: 'No pinned notices right now',
          description: 'Visit the Notices board to view all recent campus circulars.',
          actionHtml: '<a href="/notices.html" class="btn btn-sm btn-indigo">Open Notices</a>'
        });
      } else {
        noticesEl.innerHTML = data.pinnedNotices
          .map(
            (n) => `
              <article class="cc-card p-3">
                <div class="d-flex justify-content-between align-items-start gap-2 mb-1">
                  <span class="badge rounded-pill text-bg-warning text-dark"><i class="bi bi-pin-angle-fill me-1"></i>${escapeHtml(n.category)}</span>
                  <span class="small text-muted">${formatDate(n.createdAt)}</span>
                </div>
                <h3 class="h6 fw-bold mb-1">${escapeHtml(n.title)}</h3>
                <p class="small text-muted mb-2">${escapeHtml(n.content.slice(0, 150))}${n.content.length > 150 ? '…' : ''}</p>
                <a href="/notices.html" class="small fw-semibold text-decoration-none" style="color: var(--cc-indigo);">Read full notice &rarr;</a>
              </article>
            `
          )
          .join('');
      }
    }

    const eventsEl = document.getElementById('upcoming-events-list');
    if (eventsEl) {
      if (!data.upcomingEvents.length) {
        eventsEl.innerHTML = renderEmptyState({
          icon: 'bi-calendar-x',
          title: 'No upcoming events scheduled',
          description: 'Check the Events page for campus activities.',
          actionHtml: '<a href="/events.html" class="btn btn-sm btn-indigo">Browse Events</a>'
        });
      } else {
        eventsEl.innerHTML = data.upcomingEvents
          .map(
            (ev) => `
              <article class="cc-card p-3 d-flex align-items-start gap-3">
                <div class="rounded-3 text-center px-3 py-2 flex-shrink-0" style="background: rgba(23, 59, 103, 0.08); min-width: 72px;">
                  <div class="small fw-bold text-uppercase" style="color: var(--cc-rose);">${new Date(ev.eventDate).toLocaleDateString('en-US', { month: 'short' })}</div>
                  <div class="fs-4 fw-bold font-display" style="color: var(--cc-indigo);">${new Date(ev.eventDate).getDate() || ''}</div>
                </div>
                <div class="flex-grow-1">
                  <h3 class="h6 fw-bold mb-1">${escapeHtml(ev.title)}</h3>
                  <div class="small text-muted mb-1"><i class="bi bi-geo-alt me-1"></i>${escapeHtml(ev.venue)}</div>
                  <div class="small text-muted"><i class="bi bi-clock me-1"></i>${formatDateTime(ev.eventDate)} &bull; ${ev.attendeeCount} attending</div>
                </div>
              </article>
            `
          )
          .join('');
      }
    }
  } catch (err) {
    console.error('Failed to load overview:', err);
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  await initLayout('home');
  renderTopicCards();
  startTypingHeadline();
  loadOverview();

  const heroTrackForm = document.getElementById('hero-track-form');
  if (heroTrackForm) {
    heroTrackForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = document.getElementById('hero-track-input').value.trim();
      if (!val) return;
      window.location.href = `/track.html?id=${encodeURIComponent(val)}`;
    });
  }
});
