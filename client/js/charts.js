import { escapeHtml, formatDate, getUrgencyBadge } from './common.js';

const PROGRESS_PALETTE = [
  { bg: 'var(--cc-blue-soft)', fg: '#2563EB', bar: 'linear-gradient(90deg, #2563EB, #60A5FA)', icon: 'bi-mortarboard-fill' },
  { bg: 'var(--cc-violet-soft)', fg: '#7C3AED', bar: 'linear-gradient(90deg, #7C3AED, #A78BFA)', icon: 'bi-building-fill-gear' },
  { bg: 'var(--cc-teal-soft)', fg: '#059669', bar: 'linear-gradient(90deg, #10B981, #34D399)', icon: 'bi-houses-fill' },
  { bg: 'var(--cc-amber-soft)', fg: '#D97706', bar: 'linear-gradient(90deg, #F59E0B, #FBBF24)', icon: 'bi-cup-hot-fill' },
  { bg: 'var(--cc-sky-soft)', fg: '#0284C7', bar: 'linear-gradient(90deg, #0EA5E9, #38BDF8)', icon: 'bi-bus-front-fill' },
  { bg: 'var(--cc-rose-soft)', fg: '#DC2626', bar: 'linear-gradient(90deg, #EF4444, #FB7185)', icon: 'bi-shield-check' }
];

const TOPIC_ICONS = {
  Academics: 'bi-mortarboard-fill',
  Infrastructure: 'bi-building-fill-gear',
  Hostel: 'bi-houses-fill',
  Canteen: 'bi-cup-hot-fill',
  Transport: 'bi-bus-front-fill',
  'Safety and conduct': 'bi-shield-check',
  Other: 'bi-chat-dots-fill'
};

export function renderStatCard({
  tone = 'blue',
  icon = 'bi-bar-chart-fill',
  label,
  value = 0,
  id = '',
  trendText = '',
  trendTone = 'up',
  sub = ''
}) {
  return `
    <div class="ft-stat-card">
      <div class="ft-stat-circle ${escapeHtml(tone)}">
        <i class="bi ${escapeHtml(icon)}" aria-hidden="true"></i>
      </div>
      <div class="ft-stat-body">
        <div class="ft-stat-label">${escapeHtml(label)}</div>
        <div class="ft-stat-value-row">
          <div class="ft-stat-value" ${id ? `id="${escapeHtml(id)}"` : ''}>${escapeHtml(value)}</div>
          ${trendText ? `<span class="ft-trend ${escapeHtml(trendTone)}">${escapeHtml(trendText)}</span>` : ''}
        </div>
        ${sub ? `<div class="ft-stat-sub">${escapeHtml(sub)}</div>` : ''}
      </div>
    </div>
  `;
}

export function renderDonutChart({ total = 0, centerLabel = 'Total', segments = [] }) {
  const r = 60;
  const circumference = 2 * Math.PI * r;
  const sum = segments.reduce((acc, s) => acc + Math.max(0, Number(s.value) || 0), 0);
  const safeSum = sum > 0 ? sum : 1;

  let offset = 0;
  const arcs = sum > 0
    ? segments
        .filter((s) => Number(s.value) > 0)
        .map((s) => {
          const val = Number(s.value) || 0;
          const len = (val / safeSum) * circumference;
          const arc = `
            <circle
              cx="80" cy="80" r="${r}"
              fill="none"
              stroke="${escapeHtml(s.color)}"
              stroke-width="20"
              stroke-dasharray="${Math.max(2, len - 2)} ${circumference}"
              stroke-dashoffset="${-offset}"
              stroke-linecap="butt"
            />
          `;
          offset += len;
          return arc;
        })
        .join('')
    : `<circle cx="80" cy="80" r="${r}" fill="none" stroke="var(--cc-bg-subtle)" stroke-width="20" />`;

  const legend = segments
    .map(
      (s) => `
        <div class="ft-donut-legend-row">
          <span class="text-muted fw-semibold d-inline-flex align-items-center">
            <span class="ft-legend-dot" style="background:${escapeHtml(s.color)};"></span>
            ${escapeHtml(s.label)}
          </span>
          <strong class="font-mono" style="color: var(--cc-indigo); font-size: 0.82rem;">${Number(s.value) || 0}</strong>
        </div>
      `
    )
    .join('');

  return `
    <div class="ft-donut-wrap">
      <svg class="ft-donut-svg" viewBox="0 0 160 160" role="img" aria-label="${escapeHtml(centerLabel)}: ${total}">
        <circle cx="80" cy="80" r="${r}" fill="none" stroke="var(--cc-bg-subtle)" stroke-width="20" />
        ${arcs}
      </svg>
      <div class="ft-donut-center">
        <div class="ft-donut-total">${total}</div>
        <div class="ft-donut-sub">${escapeHtml(centerLabel)}</div>
      </div>
    </div>
    <div class="ft-donut-legend mt-auto">${legend}</div>
  `;
}

export function renderProgressList(items = [], emptyLabel = 'No breakdown data yet.') {
  if (!items.length) {
    return `<p class="text-muted small mb-0">${escapeHtml(emptyLabel)}</p>`;
  }
  const maxVal = Math.max(1, ...items.map((i) => Number(i.count) || 0));
  const total = Math.max(1, items.reduce((a, b) => a + (Number(b.count) || 0), 0));

  return `
    <div class="ft-progress-list">
      ${items
        .slice(0, 5)
        .map((item, idx) => {
          const pal = PROGRESS_PALETTE[idx % PROGRESS_PALETTE.length];
          const icon = item.icon || TOPIC_ICONS[item.label] || pal.icon;
          const val = Number(item.count) || 0;
          const pct = item.pct !== undefined ? Number(item.pct) : Math.round((val / total) * 100);
          const barWidth = item.pct !== undefined
            ? Math.max(0, Math.min(100, pct))
            : val === 0 ? 0 : Math.max(8, Math.round((val / maxVal) * 100));
          return `
            <div class="ft-progress-row">
              <div class="ft-progress-icon" style="background:${pal.bg}; color:${pal.fg};">
                <i class="bi ${escapeHtml(icon)}" aria-hidden="true"></i>
              </div>
              <div class="min-w-0">
                <div class="ft-progress-meta">
                  <span class="ft-progress-name">${escapeHtml(item.label)}</span>
                  <span class="ft-progress-pct">${item.rightLabel ? escapeHtml(item.rightLabel) : `${pct}%`}</span>
                </div>
                <div class="ft-progress-track">
                  <div class="ft-progress-fill" style="width:${barWidth}%; background:${pal.bar};"></div>
                </div>
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

export function renderWeekStrip(events = []) {
  const today = new Date();
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const start = new Date(today);
  start.setDate(today.getDate() - today.getDay());

  const eventDates = new Set(
    events
      .map((ev) => {
        const d = new Date(ev.eventDate);
        return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      })
      .filter(Boolean)
  );

  const cells = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    const isToday = d.toDateString() === today.toDateString();
    const hasEvent = eventDates.has(key);
    return `
      <div class="ft-day-cell ${isToday ? 'is-today' : ''}">
        <span>${dayNames[i]}</span>
        <strong>${d.getDate()}</strong>
        ${hasEvent || isToday ? '<span class="ft-day-dot"></span>' : '<span style="height:4px;"></span>'}
      </div>
    `;
  }).join('');

  return `<div class="ft-week-strip">${cells}</div>`;
}

export function renderStackedBarChart(complaints = []) {
  const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const buckets = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    return {
      label: dayLabels[d.getDay()],
      key: d.toDateString(),
      resolved: 0,
      progress: 0,
      newCount: 0
    };
  });

  // Also fallback nicely if all complaints are older than 7 days: distribute by weekday!
  let anyRecent = false;
  complaints.forEach((c) => {
    const raw = c.createdAt ? (c.createdAt.includes('T') ? c.createdAt : c.createdAt.replace(' ', 'T')) : '';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return;
    const match = buckets.find((b) => b.key === d.toDateString());
    if (match) {
      anyRecent = true;
      if (['Resolved', 'Closed'].includes(c.status)) match.resolved += 1;
      else if (['Assigned', 'In progress'].includes(c.status)) match.progress += 1;
      else match.newCount += 1;
    }
  });

  if (!anyRecent && complaints.length) {
    complaints.forEach((c) => {
      const raw = c.createdAt ? (c.createdAt.includes('T') ? c.createdAt : c.createdAt.replace(' ', 'T')) : '';
      const d = new Date(raw);
      if (Number.isNaN(d.getTime())) return;
      const lbl = dayLabels[d.getDay()];
      const match = buckets.find((b) => b.label === lbl);
      if (match) {
        if (['Resolved', 'Closed'].includes(c.status)) match.resolved += 1;
        else if (['Assigned', 'In progress'].includes(c.status)) match.progress += 1;
        else match.newCount += 1;
      }
    });
  }

  const maxTotal = Math.max(1, ...buckets.map((b) => b.resolved + b.progress + b.newCount));

  const cols = buckets
    .map((b) => {
      const total = b.resolved + b.progress + b.newCount;
      const scale = (n) => (total === 0 ? 0 : Math.round((n / maxTotal) * 140));
      const hRes = scale(b.resolved);
      const hProg = scale(b.progress);
      const hNew = scale(b.newCount);
      return `
        <div class="ft-bar-col" title="${escapeHtml(b.label)}: ${b.resolved} resolved, ${b.progress} in progress, ${b.newCount} received">
          <div class="ft-bar-stack" style="height: ${Math.max(8, hRes + hProg + hNew)}px;">
            ${hRes ? `<div class="ft-bar-seg-resolved" style="height:${hRes}px;"></div>` : ''}
            ${hProg ? `<div class="ft-bar-seg-progress" style="height:${hProg}px;"></div>` : ''}
            ${hNew ? `<div class="ft-bar-seg-new" style="height:${hNew}px;"></div>` : ''}
          </div>
          <span class="ft-bar-label">${escapeHtml(b.label)}</span>
        </div>
      `;
    })
    .join('');

  return `
    <div class="ft-bar-chart">${cols}</div>
    <div class="d-flex flex-wrap justify-content-center gap-3 small text-muted mt-3">
      <span class="d-inline-flex align-items-center"><span class="ft-legend-dot" style="background:#2563EB;"></span>Resolved</span>
      <span class="d-inline-flex align-items-center"><span class="ft-legend-dot" style="background:#60A5FA;"></span>In Progress</span>
      <span class="d-inline-flex align-items-center"><span class="ft-legend-dot" style="background:#CBD5E1;"></span>Received</span>
    </div>
  `;
}

export function renderKanbanBoard(complaints = [], { renderAction = null } = {}) {
  const columns = [
    {
      key: 'received',
      title: 'Received',
      cls: 'col-received',
      icon: 'bi-inbox-fill',
      iconColor: '#64748B',
      items: complaints.filter((c) => c.status === 'Received' && !c.escalatedToAdmin)
    },
    {
      key: 'progress',
      title: 'Assigned & In Progress',
      cls: 'col-progress',
      icon: 'bi-gear-wide-connected',
      iconColor: '#2563EB',
      items: complaints.filter((c) => ['Assigned', 'In progress'].includes(c.status) && !c.escalatedToAdmin)
    },
    {
      key: 'review',
      title: 'Escalated / Priority',
      cls: 'col-review',
      icon: 'bi-exclamation-triangle-fill',
      iconColor: '#D97706',
      items: complaints.filter((c) => !['Resolved', 'Closed'].includes(c.status) && (c.escalatedToAdmin || c.urgency === 'High' && c.status === 'Received'))
    },
    {
      key: 'done',
      title: 'Resolved & Closed',
      cls: 'col-done',
      icon: 'bi-check-circle-fill',
      iconColor: '#10B981',
      items: complaints.filter((c) => ['Resolved', 'Closed'].includes(c.status))
    }
  ];

  // Ensure no duplicate items between received and escalated-high
  const reviewIds = new Set(columns[2].items.map((i) => i.id));
  columns[0].items = columns[0].items.filter((i) => !reviewIds.has(i.id));

  return `
    <div class="ft-kanban-grid">
      ${columns
        .map(
          (col) => `
            <div class="ft-kb-col ${col.cls}">
              <div class="ft-kb-col-header">
                <i class="bi ${col.icon}" style="color:${col.iconColor};" aria-hidden="true"></i>
                <span>${escapeHtml(col.title)}</span>
                <span class="ft-kb-count ms-auto">${col.items.length}</span>
              </div>
              ${
                col.items.length
                  ? col.items
                      .slice(0, 8)
                      .map(
                        (c) => `
                          <article class="ft-kb-card">
                            <div class="d-flex justify-content-between align-items-center gap-1 mb-1">
                              <span class="font-mono small fw-bold" style="color: var(--cc-blue); font-size:0.74rem;">${escapeHtml(c.trackingId)}</span>
                              <span class="badge text-bg-light border" style="font-size:0.68rem;">${escapeHtml(c.topic)}</span>
                            </div>
                            <div class="ft-kb-desc">${escapeHtml(c.description)}</div>
                            <div class="ft-kb-footer">
                              <div class="d-flex align-items-center gap-1 flex-wrap">
                                ${getUrgencyBadge(c.urgency)}
                                <span class="text-muted" style="font-size:0.7rem;">${formatDate(c.createdAt)}</span>
                              </div>
                              ${renderAction ? renderAction(c) : `<a href="/track.html?id=${encodeURIComponent(c.trackingId)}" class="btn btn-sm btn-light py-0 px-2" style="font-size:0.72rem;">View</a>`}
                            </div>
                          </article>
                        `
                      )
                      .join('')
                  : '<div class="text-center small text-muted py-4">No items here</div>'
              }
            </div>
          `
        )
        .join('')}
    </div>
  `;
}
