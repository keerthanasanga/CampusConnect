const API_BASE = '/api/v1';

export async function apiRequest(path, options = {}) {
  const { method = 'GET', body = null, isFormData = false, headers = {} } = options;

  const fetchOptions = {
    method,
    credentials: 'include',
    // Public data such as departments can change after a deployment; avoid
    // phones reusing an older empty API response from their browser cache.
    cache: method === 'GET' ? 'no-store' : 'default',
    headers: { ...headers }
  };

  if (body !== null) {
    if (isFormData) {
      fetchOptions.body = body;
    } else {
      fetchOptions.headers['Content-Type'] = 'application/json';
      fetchOptions.body = JSON.stringify(body);
    }
  }

  const response = await fetch(`${API_BASE}${path}`, fetchOptions);
  const contentType = response.headers.get('content-type') || '';

  if (contentType.includes('text/csv')) {
    if (!response.ok) {
      throw new Error('Failed to export CSV');
    }
    return response.blob();
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const errMsg =
      (payload && payload.error && payload.error.message) ||
      `Request failed (${response.status})`;
    const error = new Error(errMsg);
    error.status = response.status;
    error.code = payload && payload.error ? payload.error.code : 'REQUEST_FAILED';
    error.details = payload && payload.error ? payload.error.details : null;
    throw error;
  }

  return payload;
}
