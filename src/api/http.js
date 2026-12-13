// Client for the FastAPI backend (used when VITE_API_URL is set).

const TOKEN_KEY = 'rv-token';

export function createHttpApi(baseUrl, storage = window.localStorage) {
  const base = baseUrl.replace(/\/$/, '');

  async function request(path, { method = 'GET', body, form } = {}) {
    const headers = {};
    const token = storage.getItem(TOKEN_KEY);
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body) headers['Content-Type'] = 'application/json';
    let res;
    try {
      res = await fetch(`${base}${path}`, { method, headers, body: form || (body && JSON.stringify(body)) });
    } catch {
      throw new Error('Cannot reach the RoadVision API. Check your connection or try again shortly.');
    }
    if (res.status === 204) return null;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401 && token) storage.removeItem(TOKEN_KEY);
      const detail = Array.isArray(data.detail) ? data.detail.map((d) => d.msg).join('; ') : data.detail;
      const err = new Error(detail || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  const query = (params = {}) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v === undefined || v === null || v === '' || v === false) continue;
      for (const item of [].concat(v)) q.append(k, String(item));
    }
    const s = q.toString();
    return s ? `?${s}` : '';
  };

  const session = (data) => {
    storage.setItem(TOKEN_KEY, data.access_token);
    return data.user;
  };

  return {
    mode: 'api',
    baseUrl: base,
    hasSession: () => Boolean(storage.getItem(TOKEN_KEY)),
    login: async (email, password) => session(await request('/api/auth/login', { method: 'POST', body: { email, password } })),
    register: async (body) => session(await request('/api/auth/register', { method: 'POST', body })),
    me: () => request('/api/auth/me'),
    logout: async () => storage.removeItem(TOKEN_KEY),
    listReports: (params) => request(`/api/reports${query(params)}`),
    getReport: (id) => request(`/api/reports/${id}`),
    createReport: ({ photo, ...fields }) => {
      const form = new FormData();
      form.append('photo', photo, 'photo.jpg');
      for (const [k, v] of Object.entries(fields)) if (v !== undefined && v !== null) form.append(k, String(v));
      return request('/api/reports', { method: 'POST', form });
    },
    updateStatus: (id, body) => request(`/api/reports/${id}/status`, { method: 'PATCH', body }),
    withdraw: (id) => request(`/api/reports/${id}`, { method: 'DELETE' }),
    summary: () => request('/api/stats/summary'),
    alerts: () => request('/api/stats/alerts'),
    myStats: () => request('/api/stats/me'),
    detect: async (blob) => {
      const form = new FormData();
      form.append('file', blob, 'image.jpg');
      return request('/api/detect', { method: 'POST', form });
    },
    photoUrl: (r) => (r.photo_url ? `${base}${r.photo_url}` : null),
    resetDemo: null,
  };
}
