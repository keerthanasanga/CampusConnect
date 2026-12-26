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
let createPollModal = null;
let pollFilter = 'all';

const AVATAR_COLORS = ['#2563EB', '#F45D8B', '#10B981', '#F59E0B', '#7C3AED'];
const AVATAR_LETTERS = ['A', 'K', 'R', 'M', 'S'];

function renderAvatarStack(totalVotes) {
  if (!totalVotes) return '';
  const count = Math.min(3, Math.max(1, totalVotes));
  const items = Array.from({ length: count }, (_, idx) =>
    `<span style="background:${AVATAR_COLORS[idx % AVATAR_COLORS.length]};">${AVATAR_LETTERS[idx % AVATAR_LETTERS.length]}</span>`
  ).join('');
  return `<div class="voter-avatar-stack" aria-hidden="true">${items}</div>`;
}

async function loadPolls() {
  const grid = document.getElementById('polls-grid');
  const kpiRow = document.getElementById('polls-kpi-row');
  grid.innerHTML = `<div class="col-12">${renderSpinner('Loading campus polls...')}</div>`;

  try {
    const res = await apiRequest('/polls?limit=24');
    const allItems = res.data.items || [];
    const openCount = allItems.filter((poll) => poll.isActive).length;
    const closedCount = allItems.length - openCount;
    const totalAllVotes = allItems.reduce((sum, poll) => sum + Number(poll.totalVotes || 0), 0);
    const myVotes = allItems.filter((poll) => poll.userVotedOptionId !== null).length;
    const participationPct = allItems.length ? Math.round((myVotes / allItems.length) * 100) : 0;

    if (kpiRow) {
      kpiRow.innerHTML = `
        <div class="col-6 col-md-3">
          ${renderStatCard({ tone: 'blue', icon: 'bi-bar-chart-fill', label: 'Total Polls', value: allItems.length, sub: 'All published' })}
        </div>
        <div class="col-6 col-md-3">
          ${renderStatCard({ tone: 'green', icon: 'bi-broadcast', label: 'Open Now', value: openCount, trendText: openCount ? 'Live' : 'Quiet', trendTone: 'up', sub: 'Accepting votes' })}
        </div>
        <div class="col-6 col-md-3">
          ${renderStatCard({ tone: 'amber', icon: 'bi-people-fill', label: 'Total Votes', value: totalAllVotes, sub: 'Community voices' })}
        </div>
        <div class="col-6 col-md-3">
          ${renderStatCard({ tone: 'violet', icon: 'bi-check2-all', label: 'Your Votes', value: myVotes, trendText: `${participationPct}%`, trendTone: 'violet', sub: 'Participation' })}
        </div>
      `;
    }

    const filterCounts = { all: allItems.length, open: openCount, closed: closedCount };
    document.querySelectorAll('.poll-filter-tab').forEach((tab) => {
      const filter = tab.dataset.filter;
      const selected = filter === pollFilter;
      tab.classList.toggle('is-active', selected);
      tab.setAttribute('aria-pressed', String(selected));
      const label = filter === 'all' ? 'All' : filter === 'open' ? 'Open' : 'Closed';
      tab.textContent = `${label} (${filterCounts[filter]})`;
    });

    const items = pollFilter === 'all'
      ? allItems
      : allItems.filter((poll) => pollFilter === 'open' ? poll.isActive : !poll.isActive);
    const totalVotes = items.reduce((sum, poll) => sum + Number(poll.totalVotes || 0), 0);
    document.getElementById('polls-count').textContent =
      `${items.length} ${pollFilter === 'all' ? 'campus' : pollFilter} ${items.length === 1 ? 'poll' : 'polls'}`;
    document.getElementById('polls-vote-summary').textContent =
      `${totalVotes} community ${totalVotes === 1 ? 'vote' : 'votes'}`;

    if (!items.length) {
      grid.innerHTML = `<div class="col-12">${renderEmptyState({
        icon: pollFilter === 'all' ? 'bi-bar-chart' : 'bi-check2-circle',
        title: pollFilter === 'all' ? 'No polls available' : `No ${pollFilter} polls`,
        description: pollFilter === 'all'
          ? 'New campus polls will appear here when they are published.'
          : `There are no ${pollFilter} polls to display right now.`
      })}</div>`;
      return;
    }

    grid.innerHTML = items
      .map((p) => {
        const hasVoted = p.userVotedOptionId !== null;
        const canVote = p.isActive && Boolean(currentUser);

        const optionsHtml = p.options
          .map((opt, idx) => {
            const isMine = p.userVotedOptionId === opt.id;
            const pct = Number(opt.percentage) || 0;
            const toneClass = `tone-${idx % 6}`;

            return canVote
              ? `
                <label class="poll-choice ${toneClass} ${isMine ? 'is-selected' : ''}">
                  <input class="poll-choice-input poll-option-input" type="radio" name="poll-${p.id}" value="${opt.id}" aria-label="${escapeHtml(opt.text)}" ${isMine ? 'checked' : ''}>
                  <span class="poll-choice-indicator" aria-hidden="true"><i class="bi bi-check"></i></span>
                  <span class="poll-choice-body">
                    <span class="poll-choice-label">${escapeHtml(opt.text)}</span>
                    <span class="poll-choice-track" aria-hidden="true"><span class="poll-choice-fill" style="width:${pct}%"></span></span>
                  </span>
                  <span class="poll-choice-stats">${pct}% <span aria-hidden="true">&middot;</span> ${opt.votes} vote${opt.votes === 1 ? '' : 's'}</span>
                </label>
              `
              : `
                <div class="poll-result-option ${toneClass} ${isMine ? 'is-mine' : ''}">
                  <div class="poll-result-heading">
                    <span class="poll-choice-label">${escapeHtml(opt.text)}${isMine ? ' <span class="poll-your-choice">Your vote</span>' : ''}</span>
                    <span class="poll-result-total">${pct}% <span aria-hidden="true">&middot;</span> ${opt.votes} vote${opt.votes === 1 ? '' : 's'}</span>
                  </div>
                  <div class="poll-result-track" role="progressbar" aria-label="${escapeHtml(opt.text)} results" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100">
                    <span class="poll-result-fill" style="width:${pct}%"></span>
                  </div>
                </div>
              `;
          })
          .join('');

        return `
          <div class="col-12 col-md-6">
            <article class="poll-card-dark" data-voted-option="${p.userVotedOptionId || ''}">
              <header class="poll-card-header">
                <span class="poll-dark-eyebrow">
                  <i class="bi bi-tag-fill poll-category-icon" aria-hidden="true"></i>
                  <span>${escapeHtml(p.category)}</span>
                </span>
                ${
                  currentUser && currentUser.role === 'admin'
                    ? `<button type="button" class="btn btn-sm poll-admin-toggle toggle-poll-btn" data-id="${p.id}">
                        <i class="bi ${p.isActive ? 'bi-pause-circle' : 'bi-play-circle'} me-1"></i>${p.isActive ? 'Close poll' : 'Reopen poll'}
                      </button>`
                    : ''
                }
              </header>

              <h2 class="poll-dark-question">${escapeHtml(p.question)}</h2>
              <p class="poll-dark-sub">
                ${p.description ? `${escapeHtml(p.description)} ` : ''}
                <span class="poll-state ${p.isActive ? 'is-open' : 'is-closed'}">${p.isActive ? 'Open for voting' : 'Results'}</span>
              </p>

              <div class="poll-choice-list" ${canVote ? 'role="radiogroup"' : ''} aria-label="${canVote ? 'Choose one poll option' : 'Poll results'}">
                ${optionsHtml}
              </div>
              ${canVote ? `<p class="poll-vote-status" aria-live="polite">${hasVoted ? 'Choose another option to update your vote.' : 'Select an option. You can change your vote while this poll is open.'}</p>` : ''}

              <footer class="poll-dark-footer">
                <div class="poll-voter-summary">
                  ${renderAvatarStack(p.totalVotes)}
                  <span><strong>${p.totalVotes.toLocaleString()}</strong> ${p.totalVotes === 1 ? 'vote' : 'votes'}</span>
                </div>
                <div class="poll-card-meta">
                  <span class="d-inline-flex align-items-center gap-1">
                    <i class="bi bi-clock"></i>
                    ${p.isActive ? (p.closesAt ? `Closes ${formatDate(p.closesAt)}` : 'Open voting') : 'Poll Ended'}
                  </span>
                  ${!currentUser && p.isActive
                    ? '<a class="poll-sign-in-link" href="/login.html?next=/polls.html">Sign in to vote <i class="bi bi-arrow-up-right" aria-hidden="true"></i></a>'
                    : hasVoted
                      ? '<span class="poll-vote-recorded"><i class="bi bi-check-circle-fill me-1" aria-hidden="true"></i>Vote recorded</span>'
                      : ''}
                </div>
              </footer>
            </article>
          </div>
        `;
      })
      .join('');

    grid.querySelectorAll('.poll-option-input').forEach((input) => {
      input.addEventListener('change', async () => {
        if (!input.checked || input.disabled) return;
        const card = input.closest('.poll-card-dark');
        const status = card.querySelector('.poll-vote-status');
        const inputs = card.querySelectorAll('.poll-option-input');
        card.querySelectorAll('.poll-choice').forEach((choice) => {
          choice.classList.toggle('is-selected', choice.contains(input));
        });
        inputs.forEach((option) => {
          option.disabled = true;
        });
        card.classList.add('is-voting');
        if (status) status.textContent = card.dataset.votedOption ? 'Updating your vote…' : 'Recording your vote…';
        try {
          const res = await apiRequest(`/polls/${input.name.slice(5)}/vote`, {
            method: 'POST',
            body: { optionId: Number(input.value) }
          });
          showToast(res.message, 'success');
          await loadPolls();
        } catch (err) {
          card.classList.remove('is-voting');
          inputs.forEach((option) => {
            option.checked = option.value === card.dataset.votedOption;
            option.disabled = false;
          });
          card.querySelectorAll('.poll-choice').forEach((choice) => {
            choice.classList.toggle('is-selected', choice.querySelector('.poll-option-input').checked);
          });
          if (status) status.textContent = 'Your vote was not changed. Choose an option to try again.';
          showToast(err.message, 'danger');
        }
      });
    });

    grid.querySelectorAll('.toggle-poll-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const res = await apiRequest(`/polls/${btn.dataset.id}/toggle`, { method: 'PATCH' });
          showToast(res.message, 'info');
          loadPolls();
        } catch (err) {
          showToast(err.message, 'danger');
        }
      });
    });
  } catch (err) {
    document.getElementById('polls-count').textContent = 'Polls could not be loaded';
    document.getElementById('polls-vote-summary').textContent = '';
    grid.innerHTML = `<div class="col-12">${renderEmptyState({
      icon: 'bi-exclamation-triangle',
      title: 'Unable to load polls',
      description: err.message
    })}</div>`;
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  currentUser = await initLayout('polls');
  createPollModal = new window.bootstrap.Modal(document.getElementById('createPollModal'));

  if (currentUser && currentUser.role === 'admin') {
    document.getElementById('open-create-poll-btn').classList.remove('d-none');
  }

  document.getElementById('create-poll-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const options = document
      .getElementById('cp-options')
      .value.split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      const res = await apiRequest('/polls', {
        method: 'POST',
        body: {
          question: document.getElementById('cp-question').value.trim(),
          category: document.getElementById('cp-cat').value.trim(),
          closesAt: document.getElementById('cp-closes').value || null,
          description: document.getElementById('cp-desc').value.trim(),
          options
        }
      });
      e.target.reset();
      createPollModal.hide();
      showToast(res.message, 'success');
      loadPolls();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  });

  document.querySelectorAll('.poll-filter-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      pollFilter = tab.dataset.filter;
      loadPolls();
    });
  });

  loadPolls();
});
