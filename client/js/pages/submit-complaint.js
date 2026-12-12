import { apiRequest } from '../api.js';
import { initLayout, showToast } from '../common.js';

document.addEventListener('DOMContentLoaded', async () => {
  const user = await initLayout('submit');
  const params = new URLSearchParams(window.location.search);
  const preselectTopic = params.get('topic');

  // Populate active categories if available
  const topicSelect = document.getElementById('vb-topic');
  try {
    const overview = await apiRequest('/public/overview');
    const cats = overview.data.categories || [];
    if (cats.length) {
      topicSelect.innerHTML = cats
        .map((c) => `<option value="${c.name}">${c.name}</option>`)
        .join('');
    }
  } catch {
    // Keep default options
  }

  if (preselectTopic) {
    const match = Array.from(topicSelect.options).find(
      (opt) => opt.value.toLowerCase() === preselectTopic.toLowerCase()
    );
    if (match) topicSelect.value = match.value;
  }

  if (!user) {
    document.getElementById('auth-required-banner').classList.remove('d-none');
    document.getElementById('login-redirect-link').href =
      `/login.html?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
    document.getElementById('vb-submit-btn').disabled = true;
  }

  const descInput = document.getElementById('vb-description');
  const charCount = document.getElementById('char-count');
  descInput.addEventListener('input', () => {
    const len = descInput.value.length;
    charCount.textContent = `${len} / 500`;
    charCount.classList.toggle('text-danger', len >= 480);
  });

  const fileInput = document.getElementById('vb-attachment');
  const previewEl = document.getElementById('attachment-preview');
  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    if (!file) {
      previewEl.innerHTML = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('File exceeds 5 MB limit', 'danger');
      fileInput.value = '';
      previewEl.innerHTML = '';
      return;
    }
    previewEl.textContent = `Selected: ${file.name} (${(file.size / 1024).toFixed(1)} KB)`;
  });

  const form = document.getElementById('complaint-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertEl = document.getElementById('submit-alert');
    const btn = document.getElementById('vb-submit-btn');
    alertEl.classList.add('d-none');

    const urgencyChecked = document.querySelector('input[name="urgency"]:checked');
    const formData = new FormData();
    formData.append('topic', topicSelect.value);
    formData.append('urgency', urgencyChecked ? urgencyChecked.value : 'Medium');
    formData.append('description', descInput.value.trim());
    formData.append('isAnonymous', document.getElementById('vb-anonymous').checked ? 'true' : 'false');
    if (fileInput.files[0]) {
      formData.append('attachment', fileInput.files[0]);
    }

    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Submitting...';

    try {
      const res = await apiRequest('/complaints', {
        method: 'POST',
        body: formData,
        isFormData: true
      });
      const created = res.data.complaint;
      document.getElementById('complaint-form-card').classList.add('d-none');
      document.getElementById('complaint-success-card').classList.remove('d-none');
      document.getElementById('generated-tracking-id').textContent = created.trackingId;
      document.getElementById('track-now-link').href = `/track.html?id=${encodeURIComponent(created.trackingId)}`;
      document.getElementById('success-anon-note').classList.toggle('d-none', !created.isAnonymous);
      showToast(`Complaint ${created.trackingId} submitted!`, 'success');
    } catch (err) {
      alertEl.textContent = err.message;
      alertEl.classList.remove('d-none');
      btn.disabled = false;
      btn.innerHTML = '<i class="bi bi-send-fill me-2"></i>Drop into VoiceBox';
    }
  });

  document.getElementById('copy-tracking-btn').addEventListener('click', async () => {
    const id = document.getElementById('generated-tracking-id').textContent.trim();
    try {
      await navigator.clipboard.writeText(id);
      showToast(`Copied ${id} to clipboard`, 'info');
    } catch {
      showToast(`Tracking ID: ${id}`, 'info');
    }
  });

  document.getElementById('submit-another-btn').addEventListener('click', () => {
    form.reset();
    charCount.textContent = '0 / 500';
    previewEl.innerHTML = '';
    const btn = document.getElementById('vb-submit-btn');
    btn.disabled = false;
    btn.innerHTML = '<i class="bi bi-send-fill me-2"></i>Drop into VoiceBox';
    document.getElementById('complaint-success-card').classList.add('d-none');
    document.getElementById('complaint-form-card').classList.remove('d-none');
  });
});
