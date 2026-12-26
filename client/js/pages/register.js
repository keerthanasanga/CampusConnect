import { apiRequest } from '../api.js';
import { initLayout, escapeHtml, getDashboardUrlForRole, showToast } from '../common.js';

document.addEventListener('DOMContentLoaded', async () => {
  const user = await initLayout('');
  if (user) {
    window.location.href = getDashboardUrlForRole(user.role);
    return;
  }

  const roleButtons = document.querySelectorAll('.role-option');
  const registerForm = document.getElementById('register-form');
  const rollInput = document.getElementById('reg-roll');
  const rollLabel = document.getElementById('reg-roll-label');
  const departmentInput = document.getElementById('reg-dept');
  const departmentLabel = document.getElementById('reg-dept-label');
  const submitButton = document.getElementById('register-btn');
  let selectedRole = 'student';
  let departmentsStatus = 'loading';
  let departmentsLoaded = false;

  roleButtons.forEach((button) => {
    button.addEventListener('click', () => {
      selectedRole = button.dataset.role;
      roleButtons.forEach((item) => {
        const active = item === button;
        item.classList.toggle('active', active);
        item.setAttribute('aria-checked', String(active));
      });

      const isFaculty = selectedRole === 'faculty';
      rollInput.required = !isFaculty;
      rollInput.disabled = isFaculty;
      rollInput.value = isFaculty ? '' : rollInput.value;
      rollLabel.textContent = isFaculty ? 'Roll Number (students only)' : 'Roll Number';
      departmentInput.required = isFaculty && departmentsLoaded;
      departmentLabel.textContent = isFaculty ? 'Department' : 'Department (optional)';
      departmentInput.options[0].textContent = isFaculty ? 'Select your department' : 'Select department (optional)';
      submitButton.textContent = isFaculty ? 'Create Faculty Account' : 'Create Student Account';
      submitButton.classList.toggle('btn-teal', isFaculty);
      submitButton.classList.toggle('btn-amber', !isFaculty);
      if (isFaculty && departmentsStatus === 'failed') {
        const alertEl = document.getElementById('register-alert');
        alertEl.textContent = 'Departments are not available yet. Please refresh the page and try again.';
        alertEl.classList.remove('d-none');
      } else if (departmentsStatus === 'loading') {
        const alertEl = document.getElementById('register-alert');
        alertEl.textContent = 'Loading departments...';
        alertEl.classList.remove('d-none');
      } else {
        document.getElementById('register-alert').classList.add('d-none');
      }
    });
  });

  try {
    let res;
    try {
      res = await apiRequest('/public/departments');
    } catch (error) {
      // Older deployments may not have the dedicated endpoint yet.
      console.warn('Dedicated department endpoint unavailable; using public overview.', error);
    }

    if (!res?.data?.departments?.length) {
      res = await apiRequest('/public/overview');
    }

    const departments = res.data?.departments || [];
    departmentInput.replaceChildren();

    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = departments.length
      ? 'Select department (optional)'
      : 'No departments available';
    departmentInput.appendChild(placeholder);

    departments.forEach((department) => {
      const option = document.createElement('option');
      option.value = department.id;
      option.textContent = `${department.name} (${department.code})`;
      departmentInput.appendChild(option);
    });

    departmentInput.disabled = false;
    departmentsLoaded = departments.length > 0;
    departmentsStatus = departmentsLoaded ? 'loaded' : 'failed';
    departmentInput.required = selectedRole === 'faculty' && departmentsLoaded;
    const alertEl = document.getElementById('register-alert');
    if (departmentsLoaded) {
      alertEl.classList.add('d-none');
    } else if (selectedRole === 'faculty') {
      alertEl.textContent = 'No departments are configured. Please contact your administrator.';
      alertEl.classList.remove('d-none');
    }
  } catch (error) {
    departmentInput.replaceChildren();
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Unable to load departments';
    departmentInput.appendChild(placeholder);
    departmentInput.disabled = false;
    departmentInput.required = false;
    departmentsLoaded = false;
    departmentsStatus = 'failed';
    if (selectedRole === 'faculty') {
      const alertEl = document.getElementById('register-alert');
      alertEl.textContent = 'Departments could not be loaded. Please refresh the page and try again.';
      alertEl.classList.remove('d-none');
    }
    console.error('Failed to load departments:', error);
  }

  document.getElementById('register-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertEl = document.getElementById('register-alert');
    const btn = document.getElementById('register-btn');
    alertEl.classList.add('d-none');

    btn.disabled = true;
    btn.textContent = 'Creating account...';

    try {
      const body = {
        fullName: document.getElementById('reg-name').value.trim(),
        email: document.getElementById('reg-email').value.trim(),
        role: selectedRole,
        rollNumber: selectedRole === 'student' ? rollInput.value.trim() : null,
        departmentId: document.getElementById('reg-dept').value || null,
        phone: document.getElementById('reg-phone').value.trim(),
        password: document.getElementById('reg-password').value
      };
      const res = await apiRequest('/auth/register', { method: 'POST', body });
      showToast('Account created! Redirecting to dashboard...', 'success');
      setTimeout(() => {
        window.location.href = getDashboardUrlForRole(res.data.user.role);
      }, 350);
    } catch (err) {
      alertEl.innerHTML = escapeHtml(err.message);
      alertEl.classList.remove('d-none');
      btn.disabled = false;
      btn.textContent = selectedRole === 'faculty' ? 'Create Faculty Account' : 'Create Student Account';
    }
  });
});
