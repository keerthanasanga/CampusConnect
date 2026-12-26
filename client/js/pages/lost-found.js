import { apiRequest } from '../api.js';
import { renderStatCard } from '../charts.js';
import {
  initLayout,
  escapeHtml,
  formatDate,
  renderSpinner,
  renderEmptyState,
  showToast
} from '../common.js';

let currentUser = null;
let postModal = null;
let contactModal = null;
let inquiriesModal = null;
let matchesModal = null;
let currentChatId = null;
let chatRefreshTimer = null;

function getInitials(name) {
  return String(name || 'Campus user')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join('')
    .toUpperCase();
}

function formatInboxTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();
  return isToday
    ? date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function formatMessageDay(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return 'Today';
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function openContactForm(itemId, title) {
  if (!currentUser) {
    window.location.href = '/login.html?next=/lost-found.html';
    return;
  }
  document.getElementById('cp-item-id').value = itemId;
  document.getElementById('contactModalTitle').textContent = `Chat about ${title}`;
  document.getElementById('cp-message').value = '';
  contactModal.show();
}

async function loadConversationMessages() {
  if (!currentChatId) return;
  const requestedChatId = String(currentChatId);
  const body = document.getElementById('chat-messages');
  try {
    const res = await apiRequest(`/lost-found/conversations/${requestedChatId}/messages`);
    if (String(currentChatId) !== requestedChatId) return;
    const messages = res.data.messages || [];
    const wasAtBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 60;
    const isNewConversation = body.dataset.conversationId !== requestedChatId;
    let previousDay = null;
    body.innerHTML = messages.map((message) => {
      const isMine = Number(message.sender_id) === Number(currentUser.id);
      const day = formatMessageDay(message.created_at);
      const dayDivider = day !== previousDay
        ? `<div class="lf-message-day"><span>${escapeHtml(day)}</span></div>`
        : '';
      previousDay = day;
      return `
        ${dayDivider}
        <div class="lf-chat-message-row ${isMine ? 'is-mine' : ''}">
          <div class="lf-message-avatar">${isMine ? '' : escapeHtml(getInitials(message.sender_name))}</div>
          <div class="lf-message-content">
            <div class="lf-message-meta">
              <span>${isMine ? 'You' : escapeHtml(message.sender_name)}</span>
              <time>${formatInboxTime(message.created_at)}</time>
            </div>
            <div class="lf-message-bubble">${escapeHtml(message.message)}</div>
          </div>
        </div>
      `;
    }).join('');
    body.dataset.conversationId = requestedChatId;
    const activeThread = [...document.querySelectorAll('.lf-inbox-thread')]
      .find((thread) => thread.dataset.id === requestedChatId);
    if (activeThread && messages.length) {
      activeThread.querySelector('.lf-inbox-thread-preview').textContent = messages[messages.length - 1].message;
      activeThread.querySelector('.lf-inbox-thread-top time').textContent = formatInboxTime(
        messages[messages.length - 1].created_at
      );
      document.getElementById('inquiries-body').prepend(activeThread);
    }
    if (isNewConversation || wasAtBottom) body.scrollTop = body.scrollHeight;
  } catch (err) {
    if (String(currentChatId) === requestedChatId) {
      body.innerHTML = `<p class="text-danger mb-0">${escapeHtml(err.message)}</p>`;
    }
  }
}

function openConversation(threadId, itemTitle, otherPerson) {
  currentChatId = String(threadId);
  document.getElementById('lf-inbox-layout').classList.add('lf-inbox-has-chat');
  document.getElementById('chat-empty-state').classList.add('d-none');
  document.getElementById('chat-active-panel').classList.remove('d-none');
  document.getElementById('chatModalTitle').textContent = otherPerson || 'Campus user';
  document.getElementById('chatModalSubtitle').textContent = itemTitle || '';
  document.getElementById('chat-peer-avatar').textContent = getInitials(otherPerson);
  document.getElementById('chat-message-input').value = '';
  document.querySelectorAll('.lf-inbox-thread').forEach((thread) => {
    const selected = thread.dataset.id === currentChatId;
    thread.classList.toggle('is-active', selected);
    thread.setAttribute('aria-pressed', String(selected));
  });
  loadConversationMessages();
}

function showInbox() {
  const contactModalElement = document.getElementById('contactPosterModal');
  if (contactModalElement.classList.contains('show')) {
    contactModalElement.addEventListener('hidden.bs.modal', () => inquiriesModal.show(), { once: true });
    contactModal.hide();
    return;
  }
  inquiriesModal.show();
}

async function openConversationList(itemId = null, selectedId = null) {
  const body = document.getElementById('inquiries-body');
  currentChatId = null;
  document.getElementById('lf-inbox-layout').classList.remove('lf-inbox-has-chat');
  document.getElementById('chat-active-panel').classList.add('d-none');
  document.getElementById('chat-empty-state').classList.remove('d-none');
  document.getElementById('chat-search').value = '';
  body.innerHTML = renderSpinner('Loading chats...');
  showInbox();
  try {
    const path = itemId
      ? `/lost-found/${itemId}/contacts`
      : '/lost-found/conversations';
    const res = await apiRequest(path);
    const chats = itemId ? res.data.contacts || [] : res.data.conversations || [];
    if (!chats.length) {
      body.innerHTML = `
        <div class="lf-inbox-list-empty">
          <i class="bi bi-chat-dots" aria-hidden="true"></i>
          <p class="mb-0">No chats yet</p>
        </div>
      `;
      return;
    }
    body.innerHTML = chats.map((chat) => {
      const otherPerson = chat.other_person || chat.sender_name || 'Campus user';
      return `
        <button type="button" class="lf-inbox-thread" aria-pressed="false"
          data-id="${chat.id}"
          data-title="${escapeHtml(chat.item_title)}"
          data-person="${escapeHtml(otherPerson)}"
          data-search="${escapeHtml(`${otherPerson} ${chat.item_title} ${chat.latest_message || ''}`.toLowerCase())}">
          <span class="lf-inbox-avatar" aria-hidden="true">${escapeHtml(getInitials(otherPerson))}</span>
          <span class="lf-inbox-thread-copy">
            <span class="lf-inbox-thread-top">
              <strong class="lf-inbox-thread-name">${escapeHtml(otherPerson)}</strong>
              <time>${formatInboxTime(chat.latest_message_at || chat.created_at)}</time>
            </span>
            <span class="lf-inbox-thread-item">${escapeHtml(chat.item_title)}</span>
            <span class="lf-inbox-thread-preview">${escapeHtml(chat.latest_message || '')}</span>
          </span>
        </button>
      `;
    }).join('');
    body.querySelectorAll('.lf-inbox-thread').forEach((thread) => {
      thread.addEventListener('click', () => openConversation(
        thread.dataset.id,
        thread.dataset.title,
        thread.dataset.person
      ));
    });
    const selectedThread = [...body.querySelectorAll('.lf-inbox-thread')]
      .find((thread) => thread.dataset.id === String(selectedId))
      || body.querySelector('.lf-inbox-thread');
    selectedThread.click();
  } catch (err) {
    body.innerHTML = `<p class="text-danger mb-0">${escapeHtml(err.message)}</p>`;
  }
}

async function loadMatches(itemId) {
  const body = document.getElementById('matches-body');
  body.innerHTML = renderSpinner('Searching found reports for matching keywords...');
  matchesModal.show();

  try {
    const res = await apiRequest(`/lost-found/${itemId}/matches`);
    const matches = res.data.matches || [];
    if (!matches.length) {
      body.innerHTML = renderEmptyState({
        icon: 'bi-search',
        title: 'No possible matches yet',
        description: 'Your report remains searchable. Check again as new found items are posted.'
      });
      return;
    }

    const isFaculty = currentUser.role === 'faculty';
    body.innerHTML = `<div class="d-grid gap-3">${matches.map(({ item, matchingKeywords }) => `
      <article class="lf-match-card">
        <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-2">
          <div>
            <span class="badge text-bg-success lf-type-badge mb-2">FOUND</span>
            <h3 class="lf-card-title mb-1">${escapeHtml(item.title)}</h3>
          </div>
          ${isFaculty ? `<span class="lf-card-meta">${escapeHtml(item.category)}</span>` : ''}
        </div>
        ${isFaculty ? `
          <p class="lf-card-description mb-2">${escapeHtml(item.description)}</p>
          <div class="lf-card-meta d-grid gap-1">
            <span><i class="bi bi-geo-alt me-1"></i>${escapeHtml(item.location)}</span>
            <span><i class="bi bi-calendar3 me-1"></i>${formatDate(item.itemDate)} · Posted by ${escapeHtml(item.posterName)}</span>
          </div>
          <span class="lf-match-keywords d-block mt-3"><i class="bi bi-key me-1"></i>Matching keywords: ${matchingKeywords.map(escapeHtml).join(', ')}</span>
        ` : '<p class="lf-card-meta mb-0">Item details are private. Message the poster with information that helps verify ownership.</p>'}
        <div class="d-flex justify-content-end mt-3">
          <button type="button" class="btn btn-indigo contact-lf-btn" data-id="${item.id}" data-title="${escapeHtml(item.title)}"><i class="bi bi-chat-dots me-1"></i>Message poster</button>
        </div>
      </article>
    `).join('')}</div>`;

    body.querySelectorAll('.contact-lf-btn').forEach((btn) => {
      btn.addEventListener('click', () => openContactForm(btn.dataset.id, btn.dataset.title));
    });
  } catch (err) {
    body.innerHTML = `<p class="text-danger mb-0">${escapeHtml(err.message)}</p>`;
  }
}

async function loadItems() {
  const grid = document.getElementById('lf-grid');
  grid.innerHTML = `<div class="col-12">${renderSpinner('Loading Lost & Found board...')}</div>`;

  const params = new URLSearchParams({
    search: document.getElementById('lf-search').value.trim(),
    itemType: document.getElementById('lf-type').value,
    limit: '24'
  });

  try {
    const res = await apiRequest(`/lost-found?${params.toString()}`);
    const items = res.data.items || [];
    const lostCount = items.filter((i) => i.itemType === 'lost').length;
    const foundCount = items.filter((i) => i.itemType === 'found').length;
    const returnedCount = items.filter((i) => i.status === 'returned').length;
    const returnPct = items.length ? Math.round((returnedCount / items.length) * 100) : 0;
    const kpiRow = document.getElementById('lf-kpi-row');
    if (kpiRow) {
      kpiRow.innerHTML = `
        <div class="col-6 col-xl-3">${renderStatCard({ tone: 'blue', icon: 'bi-box-seam-fill', label: 'Total Reports', value: items.length, sub: 'On the board' })}</div>
        <div class="col-6 col-xl-3">${renderStatCard({ tone: 'rose', icon: 'bi-search', label: 'Lost Items', value: lostCount, sub: 'Actively searched' })}</div>
        <div class="col-6 col-xl-3">${renderStatCard({ tone: 'violet', icon: 'bi-bag-check-fill', label: 'Found Items', value: foundCount, sub: 'Waiting for claim' })}</div>
        <div class="col-6 col-xl-3">${renderStatCard({ tone: 'green', icon: 'bi-check-circle-fill', label: 'Returned', value: returnedCount, trendText: `↑ ${returnPct}%`, trendTone: 'up', sub: 'Reunited rate' })}</div>
      `;
    }

    if (!items.length) {
      grid.innerHTML = `<div class="col-12">${renderEmptyState({
        icon: 'bi-box-seam',
        title: 'No items match your filter',
        description: 'Post a lost or found item above to help reconnect belongings on campus.'
      })}</div>`;
      return;
    }

    grid.innerHTML = items
      .map((item) => {
        const isOwner = currentUser && Number(currentUser.id) === Number(item.posterId);
        const canViewDetails = currentUser && (currentUser.role === 'faculty' || isOwner);
        const canManage = currentUser && (currentUser.role === 'faculty' || isOwner);
        const typeBadge =
          item.itemType === 'lost'
            ? '<span class="badge text-bg-danger">LOST</span>'
            : '<span class="badge text-bg-success">FOUND</span>';

        if (!canViewDetails) {
          return `
            <div class="col-md-6 col-lg-4">
              <article class="cc-card lf-item-card h-100">
                <div class="lf-item-card-content">
                  <div class="d-flex align-items-center gap-2 mb-2">${typeBadge}<span class="lf-card-meta">Details private</span></div>
                  <h2 class="lf-card-title mb-2">${escapeHtml(item.title)}</h2>
                  <p class="lf-card-description mb-0">
                  ${item.itemType === 'found'
                    ? 'To check whether this belongs to you, file a lost-item report with identifying features. Possible matches are private to you and faculty.'
                    : 'To protect the owner, identifying details are visible only to the person who posted this report and faculty.'}
                  </p>
                </div>
              </article>
            </div>
          `;
        }

        const statusBadge =
          item.status === 'returned'
            ? '<span class="badge text-bg-secondary"><i class="bi bi-check2 me-1"></i>Returned</span>'
            : '<span class="badge text-bg-warning text-dark">Open</span>';

        const thumbHtml = item.photoUrl
          ? `<img src="${escapeHtml(item.photoUrl)}" alt="${escapeHtml(item.title)}" class="item-thumb">`
          : `<div class="event-banner-placeholder rounded-top-4" style="background: ${item.itemType === 'lost' ? 'linear-gradient(135deg, #EF4444, #F43F5E)' : 'linear-gradient(135deg, #2563EB, #4F46E5)'};"><i class="bi bi-bag-check" aria-hidden="true"></i></div>`;

        return `
          <div class="col-md-6 col-lg-4">
            <article class="cc-card cc-card-hover h-100 d-flex flex-column overflow-hidden">
              ${thumbHtml}
              <div class="lf-item-card-content d-flex flex-column flex-grow-1">
                <div class="d-flex justify-content-between align-items-center mb-2">
                  <div class="d-flex flex-wrap gap-1">${typeBadge} ${statusBadge}</div>
                  <span class="lf-card-meta">${escapeHtml(item.category)}</span>
                </div>
                <h2 class="lf-card-title mb-2">${escapeHtml(item.title)}</h2>
                <p class="lf-card-description flex-grow-1 mb-3">${escapeHtml(item.description)}</p>
                <div class="lf-card-meta mb-3 d-grid gap-1">
                  <div><i class="bi bi-geo-alt me-1"></i>${escapeHtml(item.location)}</div>
                  <div><i class="bi bi-calendar3 me-1"></i>${formatDate(item.itemDate)} &bull; By ${escapeHtml(item.posterName)}</div>
                  ${item.itemType === 'found' ? '<div class="lf-privacy-note"><i class="bi bi-shield-lock me-1"></i>Full details are private to the poster and faculty</div>' : ''}
                </div>
                <div class="d-flex flex-wrap gap-2">
                  ${
                    canManage && item.status === 'open'
                      ? `<button type="button" class="btn btn-sm btn-teal return-lf-btn" data-id="${item.id}"><i class="bi bi-check2-circle me-1"></i>Mark Returned</button>`
                      : ''
                  }
                  ${
                    item.itemType === 'lost' && item.status === 'open'
                      ? `<button type="button" class="btn btn-sm btn-indigo find-matches-btn" data-id="${item.id}"><i class="bi bi-search me-1"></i>Find Matches</button>`
                      : ''
                  }
                  ${
                    canManage
                      ? `<button type="button" class="btn btn-sm btn-outline-indigo inquiries-lf-btn" data-id="${item.id}" title="View chats"><i class="bi bi-chat-dots"></i> (${item.contactCount})</button>`
                      : ''
                  }
                </div>
              </div>
            </article>
          </div>
        `;
      })
      .join('');

    grid.querySelectorAll('.return-lf-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const res = await apiRequest(`/lost-found/${btn.dataset.id}/return`, { method: 'PATCH' });
          showToast(res.message, 'success');
          loadItems();
        } catch (err) {
          showToast(err.message, 'danger');
        }
      });
    });

    grid.querySelectorAll('.find-matches-btn').forEach((btn) => {
      btn.addEventListener('click', () => loadMatches(btn.dataset.id));
    });

    grid.querySelectorAll('.inquiries-lf-btn').forEach((btn) => {
      btn.addEventListener('click', () => openConversationList(btn.dataset.id));
    });
  } catch (err) {
    grid.innerHTML = `<div class="col-12">${renderEmptyState({
      icon: 'bi-exclamation-triangle',
      title: 'Failed to load Lost & Found items',
      description: err.message
    })}</div>`;
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  currentUser = await initLayout('lost-found');
  postModal = new window.bootstrap.Modal(document.getElementById('postLfModal'));
  contactModal = new window.bootstrap.Modal(document.getElementById('contactPosterModal'));
  inquiriesModal = new window.bootstrap.Modal(document.getElementById('inquiriesModal'));
  matchesModal = new window.bootstrap.Modal(document.getElementById('matchesModal'));

  document.getElementById('open-conversations-btn').addEventListener('click', () => {
    if (!currentUser) {
      window.location.href = '/login.html?next=/lost-found.html';
      return;
    }
    openConversationList();
  });

  document.getElementById('inquiriesModal').addEventListener('shown.bs.modal', () => {
    loadConversationMessages();
    chatRefreshTimer = window.setInterval(loadConversationMessages, 5000);
  });
  document.getElementById('inquiriesModal').addEventListener('hidden.bs.modal', () => {
    window.clearInterval(chatRefreshTimer);
    chatRefreshTimer = null;
    currentChatId = null;
    document.getElementById('lf-inbox-layout').classList.remove('lf-inbox-has-chat');
  });
  document.getElementById('chat-search').addEventListener('input', (e) => {
    const searchTerm = e.target.value.trim().toLowerCase();
    document.querySelectorAll('.lf-inbox-thread').forEach((thread) => {
      thread.hidden = !thread.dataset.search.includes(searchTerm);
    });
  });
  document.getElementById('chat-back-btn').addEventListener('click', () => {
    currentChatId = null;
    document.getElementById('lf-inbox-layout').classList.remove('lf-inbox-has-chat');
    document.getElementById('chat-active-panel').classList.add('d-none');
    document.getElementById('chat-empty-state').classList.remove('d-none');
  });

  document.getElementById('lf-in-date').value = new Date().toISOString().slice(0, 10);
  const itemTypeInput = document.getElementById('lf-in-type');
  const updateTypeGuidance = () => {
    const isLost = itemTypeInput.value === 'lost';
    document.getElementById('lf-in-desc-label').textContent = isLost
      ? 'Describe identifying features'
      : 'Found item details';
    document.getElementById('lf-in-desc').placeholder = isLost
      ? 'Color, brand, size, scratches, stickers or other features that can help identify your item.'
      : 'Describe where it was found and its condition. Keep one unique detail private so the owner can verify it.';
    document.getElementById('lf-privacy-note').textContent = isLost
      ? 'Your identifying details are private to you and faculty. Use Find Matches to compare them privately with found reports.'
      : 'The public board shows only the item name. The photo, location and identifying details are private to you and faculty.';
  };
  itemTypeInput.addEventListener('change', updateTypeGuidance);
  updateTypeGuidance();

  document.getElementById('open-post-lf-btn').addEventListener('click', () => {
    if (!currentUser) {
      window.location.href = '/login.html?next=/lost-found.html';
      return;
    }
    postModal.show();
  });

  document.getElementById('lf-filter-form').addEventListener('submit', (e) => {
    e.preventDefault();
    loadItems();
  });

  document.getElementById('post-lf-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const formData = new FormData();
    formData.append('itemType', document.getElementById('lf-in-type').value);
    formData.append('title', document.getElementById('lf-in-title').value.trim());
    formData.append('category', document.getElementById('lf-in-cat').value);
    formData.append('location', document.getElementById('lf-in-loc').value.trim());
    formData.append('itemDate', document.getElementById('lf-in-date').value);
    formData.append('description', document.getElementById('lf-in-desc').value.trim());
    const photo = document.getElementById('lf-in-photo').files[0];
    if (photo) formData.append('photo', photo);

    try {
      const res = await apiRequest('/lost-found', {
        method: 'POST',
        body: formData,
        isFormData: true
      });
      e.target.reset();
      document.getElementById('lf-in-date').value = new Date().toISOString().slice(0, 10);
      updateTypeGuidance();
      postModal.hide();
      showToast(res.message, 'success');
      loadItems();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  });

  document.getElementById('contact-poster-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('cp-item-id').value;
    try {
      const res = await apiRequest(`/lost-found/${id}/contact`, {
        method: 'POST',
        body: {
          message: document.getElementById('cp-message').value.trim()
        }
      });
      showToast(res.message, 'success');
      openConversationList(null, res.data.contact.id);
      loadItems();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  });

  document.getElementById('chat-message-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!currentChatId) return;
    const input = document.getElementById('chat-message-input');
    const message = input.value.trim();
    if (!message) return;
    try {
      await apiRequest(`/lost-found/conversations/${currentChatId}/messages`, {
        method: 'POST',
        body: { message }
      });
      input.value = '';
      await loadConversationMessages();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  });

  loadItems();
  const matchItemId = new URLSearchParams(window.location.search).get('matchItem');
  if (matchItemId && currentUser && currentUser.role === 'faculty') {
    loadMatches(matchItemId);
  }
});
