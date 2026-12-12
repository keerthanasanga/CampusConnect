import { apiRequest } from '../api.js';
import {
  initLayout,
  escapeHtml,
  formatDate,
  renderSpinner,
  renderEmptyState,
  showToast
} from '../common.js';

let currentUser = null;
let createPollModal = null;
let pollFilter = 'all';

async function loadPolls() {
  const grid = document.getElementById('polls-grid');
  grid.innerHTML = `<div class="col-12">${renderSpinner('Loading campus polls...')}</div>`;

  try {
    const res = await apiRequest('/polls?limit=24');
    const allItems = res.data.items || [];
    const openCount = allItems.filter((poll) => poll.isActive).length;
    const closedCount = allItems.length - openCount;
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
        const canVote = p.isActive && !hasVoted;

        const optionsHtml = p.options
          .map((opt) => {
            const isMine = p.userVotedOptionId === opt.id;
            const optionBody = `
              <span class="poll-option-copy">
                <span class="poll-option-name">
                  ${escapeHtml(opt.text)}
                  ${isMine ? '<i class="bi bi-check-circle-fill ms-1" aria-label="Your vote"></i>' : ''}
                </span>
                <span class="poll-option-count">${opt.percentage}% <span>(${opt.votes} vote${opt.votes === 1 ? '' : 's'})</span></span>
              </span>
              <span class="poll-bar-track" aria-hidden="true">
                <span class="poll-bar-fill" style="width: ${opt.percentage}%;"></span>
              </span>
            `;
            return `
              ${
                canVote
                  ? `<label class="poll-option poll-option-votable ${isMine ? 'is-selected' : ''}">
                      <input class="poll-option-input" type="radio" name="poll-${p.id}" value="${opt.id}" aria-label="${escapeHtml(opt.text)}">
                      ${optionBody}
                    </label>`
                  : `<div class="poll-option ${isMine ? 'is-selected' : ''}">${optionBody}</div>`
              }
            `;
          })
          .join('');

        return `
          <div class="col-12">
            <article class="poll-card">
              <header class="poll-card-header">
                <div class="poll-card-tags">
                  <span class="poll-category"><i class="bi bi-chat-square-text"></i>${escapeHtml(p.category)}</span>
                  <span class="poll-state ${p.isActive ? 'is-active' : 'is-closed'}">
                    <span class="poll-state-dot"></span>${p.isActive ? 'Open' : 'Closed'}
                  </span>
                </div>
                ${
                  currentUser && currentUser.role === 'admin'
                    ? `<button type="button" class="btn btn-sm btn-outline-indigo toggle-poll-btn" data-id="${p.id}">
                        <i class="bi ${p.isActive ? 'bi-pause-circle' : 'bi-play-circle'} me-1"></i>${p.isActive ? 'Close poll' : 'Reopen poll'}
                      </button>`
                    : ''
                }
              </header>
              <h2 class="poll-question">${escapeHtml(p.question)}</h2>
              ${p.description ? `<p class="poll-description">${escapeHtml(p.description)}</p>` : ''}

              <div class="poll-options" ${canVote ? 'role="radiogroup"' : ''} aria-label="${canVote ? 'Choose one poll option' : 'Poll results'}">
                ${optionsHtml}
              </div>

              <footer class="poll-card-footer">
                <div class="poll-meta">
                  <span><i class="bi bi-people me-1"></i><strong>${p.totalVotes}</strong> vote${p.totalVotes === 1 ? '' : 's'}</span>
                  <span><i class="bi bi-clock me-1"></i>${p.closesAt ? `Closes ${formatDate(p.closesAt)}` : 'No closing date'}</span>
                </div>
                ${
                  canVote
                    ? `<button type="button" class="btn btn-indigo poll-vote-btn" data-poll="${p.id}" ${currentUser ? 'disabled' : ''}>
                        ${currentUser ? 'Submit vote' : 'Sign in to vote'}<i class="bi bi-arrow-right ms-2"></i>
                      </button>`
                    : `<span class="poll-result-note">${hasVoted ? '<i class="bi bi-check-circle-fill me-1"></i>You voted' : 'Voting is closed'}</span>`
                }
              </footer>
            </article>
          </div>
        `;
      })
      .join('');

    grid.querySelectorAll('.poll-option-input').forEach((input) => {
      input.addEventListener('change', () => {
        const card = input.closest('.poll-card');
        card.querySelectorAll('.poll-option-votable').forEach((option) => {
          option.classList.toggle('is-selected', option.contains(input) && input.checked);
        });
        card.querySelector('.poll-vote-btn').disabled = false;
      });
    });

    grid.querySelectorAll('.poll-vote-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!currentUser) {
          window.location.href = '/login.html?next=/polls.html';
          return;
        }
        const selected = grid.querySelector(`input[name="poll-${btn.dataset.poll}"]:checked`);
        if (!selected) return;
        try {
          const res = await apiRequest(`/polls/${btn.dataset.poll}/vote`, {
            method: 'POST',
            body: { optionId: Number(selected.value) }
          });
          showToast(res.message, 'success');
          loadPolls();
        } catch (err) {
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
