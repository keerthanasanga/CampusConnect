import { apiRequest } from '../api.js';
import { initLayout, getDashboardUrlForRole, showToast } from '../common.js';

function showPanel(mode) {
  document.getElementById('login-panel').classList.toggle('d-none', mode !== 'login');
  document.getElementById('forgot-panel').classList.toggle('d-none', mode !== 'forgot');
  document.getElementById('reset-panel').classList.toggle('d-none', mode !== 'reset');
}

document.addEventListener('DOMContentLoaded', async () => {
  const user = await initLayout('');
  const params = new URLSearchParams(window.location.search);
  const nextUrl = params.get('next');

  if (user && !params.get('mode')) {
    window.location.href = nextUrl || getDashboardUrlForRole(user.role);
    return;
  }

  if (params.get('mode') === 'reset') {
    showPanel('reset');
    if (params.get('token')) {
      document.getElementById('reset-token').value = params.get('token');
    }
  }

  document.getElementById('show-forgot-btn').addEventListener('click', () => showPanel('forgot'));
  document.getElementById('back-to-login-1').addEventListener('click', () => showPanel('login'));
  document.getElementById('back-to-login-2').addEventListener('click', () => showPanel('login'));
  document.getElementById('go-to-reset-btn').addEventListener('click', () => showPanel('reset'));

  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertEl = document.getElementById('login-alert');
    const submitBtn = document.getElementById('login-submit-btn');
    alertEl.classList.add('d-none');

    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;

    submitBtn.disabled = true;
    submitBtn.textContent = 'Signing in...';

    try {
      const res = await apiRequest('/auth/login', {
        method: 'POST',
        body: { email, password }
      });
      showToast(`Welcome back, ${res.data.user.full_name}!`, 'success');
      const target = nextUrl || getDashboardUrlForRole(res.data.user.role);
      setTimeout(() => {
        window.location.href = target;
      }, 300);
    } catch (err) {
      alertEl.textContent = err.message;
      alertEl.classList.remove('d-none');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Sign in';
    }
  });

  document.getElementById('forgot-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertEl = document.getElementById('forgot-alert');
    alertEl.classList.add('d-none');
    try {
      const email = document.getElementById('forgot-email').value.trim();
      const res = await apiRequest('/auth/forgot-password', {
        method: 'POST',
        body: { email }
      });
      alertEl.className = 'alert alert-success';
      alertEl.textContent = res.devResetToken
        ? `${res.message} Dev reset token: ${res.devResetToken}`
        : res.message;
      alertEl.classList.remove('d-none');
      if (res.devResetToken) {
        document.getElementById('reset-token').value = res.devResetToken;
      }
    } catch (err) {
      alertEl.className = 'alert alert-danger';
      alertEl.textContent = err.message;
      alertEl.classList.remove('d-none');
    }
  });

  document.getElementById('reset-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertEl = document.getElementById('reset-alert');
    alertEl.classList.add('d-none');
    try {
      const token = document.getElementById('reset-token').value.trim();
      const password = document.getElementById('reset-password').value;
      const res = await apiRequest('/auth/reset-password', {
        method: 'POST',
        body: { token, password }
      });
      showToast(res.message, 'success');
      showPanel('login');
    } catch (err) {
      alertEl.className = 'alert alert-danger';
      alertEl.textContent = err.message;
      alertEl.classList.remove('d-none');
    }
  });
});
