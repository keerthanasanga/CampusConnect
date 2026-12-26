import { apiRequest } from '../api.js';
import { initLayout, requireAuth, escapeHtml, showToast } from '../common.js';

function hydrateCard(user) {
  const avatar = document.getElementById('profile-avatar');
  avatar.style.background = user.avatar_color || 'linear-gradient(135deg, #2563EB 0%, #4F46E5 100%)';
  avatar.textContent = (user.full_name || 'U').trim().charAt(0).toUpperCase();
  document.getElementById('prof-display-name').textContent = user.full_name;
  document.getElementById('prof-display-email').textContent = user.email;
  document.getElementById('prof-role-badge').textContent = user.role;
  if (user.roll_number) {
    const rollEl = document.getElementById('prof-roll-badge');
    rollEl.textContent = user.roll_number;
    rollEl.classList.remove('d-none');
  }
  document.getElementById('prof-dept-label').textContent = user.department_name
    ? `Department: ${user.department_name}`
    : 'No department assigned';
}

document.addEventListener('DOMContentLoaded', async () => {
  await initLayout('');
  const user = await requireAuth();
  if (!user) return;

  try {
    const overview = await apiRequest('/public/overview');
    const select = document.getElementById('prof-dept');
    (overview.data.departments || []).forEach((d) => {
      const opt = document.createElement('option');
      opt.value = d.id;
      opt.textContent = `${d.name} (${d.code})`;
      select.appendChild(opt);
    });
  } catch {
    // Non-blocking
  }

  hydrateCard(user);
  document.getElementById('prof-name').value = user.full_name || '';
  document.getElementById('prof-phone').value = user.phone || '';
  document.getElementById('prof-bio').value = user.bio || '';
  if (user.department_id) {
    document.getElementById('prof-dept').value = String(user.department_id);
  }

  document.getElementById('profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await apiRequest('/users/profile', {
        method: 'PUT',
        body: {
          fullName: document.getElementById('prof-name').value.trim(),
          phone: document.getElementById('prof-phone').value.trim(),
          bio: document.getElementById('prof-bio').value.trim(),
          departmentId: document.getElementById('prof-dept').value || null
        }
      });
      hydrateCard(res.data.user);
      showToast('Profile saved!', 'success');
    } catch (err) {
      showToast(err.message, 'danger');
    }
  });

  document.getElementById('password-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await apiRequest('/users/password', {
        method: 'PUT',
        body: {
          currentPassword: document.getElementById('pwd-current').value,
          newPassword: document.getElementById('pwd-new').value
        }
      });
      e.target.reset();
      showToast(res.message, 'success');
    } catch (err) {
      showToast(escapeHtml(err.message), 'danger');
    }
  });
});
