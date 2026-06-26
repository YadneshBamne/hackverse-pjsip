'use strict';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export async function fetchWithAuth(endpoint: string, options: RequestInit = {}) {
  const token = typeof window !== 'undefined' ? localStorage.getItem('accessToken') : null;
  
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
    ...(options.headers || {})
  };

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers
  });

  if (response.status === 401 || response.status === 403) {
    // Session expired
    if (typeof window !== 'undefined') {
      localStorage.removeItem('accessToken');
      localStorage.removeItem('user');
      window.location.href = '/login';
    }
  }

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || `Request failed with status ${response.status}`);
  }

  return response.json();
}

export const api = {
  auth: {
    login: async (username: string, password: string) => {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      if (!res.ok) throw new Error('Invalid credentials');
      return res.json();
    },
    logout: async () => {
      return fetchWithAuth('/auth/logout', { method: 'POST' });
    }
  },
  tickets: {
    search: async (params: { category?: string; priority?: string; status?: string; search?: string; page?: number; limit?: number }) => {
      const query = new URLSearchParams(params as any).toString();
      return fetchWithAuth(`/tickets/search?${query}`);
    },
    assign: async (id: string, assignedTo: string) => {
      return fetchWithAuth(`/tickets/${id}/assign`, {
        method: 'PUT',
        body: JSON.stringify({ assignedTo })
      });
    },
    updateStatus: async (id: string, status: string, reason?: string) => {
      return fetchWithAuth(`/tickets/${id}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status, reason })
      });
    },
    addNote: async (id: string, note: string) => {
      return fetchWithAuth(`/tickets/${id}/notes`, {
        method: 'POST',
        body: JSON.stringify({ note })
      });
    },
    merge: async (id: string, childTicketId: string) => {
      return fetchWithAuth(`/tickets/${id}/merge`, {
        method: 'POST',
        body: JSON.stringify({ childTicketId })
      });
    }
  },
  gis: {
    getHeatmaps: async () => {
      return fetchWithAuth('/gis/heatmaps');
    },
    getClusters: async () => {
      return fetchWithAuth('/gis/clusters');
    }
  },
  monitor: {
    getActiveCalls: async () => {
      return fetchWithAuth('/monitor/active-calls');
    },
    triggerIntervention: async (channelId: string, action: string, supervisorExtension?: string) => {
      return fetchWithAuth(`/monitor/call/${channelId}/intervention`, {
        method: 'POST',
        body: JSON.stringify({ action, supervisorExtension })
      });
    }
  }
};
