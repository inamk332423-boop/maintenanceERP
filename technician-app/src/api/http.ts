import type { Api, Session } from './types';

/**
 * Client for the real server. Every call is a plain JSON request; the endpoints are listed in docs/API.md.
 * Set EXPO_PUBLIC_API_URL (for example https://erp.example.com/api) to use it.
 */
export function createHttpApi(base: string): Api {
  let token = '';
  async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(base.replace(/\/$/, '') + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) {
      let msg = 'Request failed (' + res.status + ')';
      try { const j = await res.json(); if (j && j.error) msg = j.error; } catch { /* keep the default message */ }
      throw new Error(msg);
    }
    return (res.status === 204 ? undefined : await res.json()) as T;
  }
  return {
    restore(s) { token = s.token; },
    async login(username, password) { const s = await req<Session>('POST', '/auth/login', { username, password }); token = s.token; return s; },
    async logout() { try { await req('POST', '/auth/logout'); } finally { token = ''; } },
    jobs: () => req('GET', '/technician/jobs'),
    startTravel: (id) => req('POST', `/technician/jobs/${id}/travel`),
    checkIn: (id, pos) => req('POST', `/technician/jobs/${id}/checkin`, pos),
    saveWork: (id, patch) => req('PATCH', `/technician/jobs/${id}/work`, patch),
    complete: (id) => req('POST', `/technician/jobs/${id}/complete`),
    updateCustomerLocation: (id, lat, lng) => req('POST', `/technician/jobs/${id}/location`, { lat, lng }),
    vanStock: () => req('GET', '/technician/van'),
    pettyCash: () => req('GET', '/technician/petty-cash'),
    requestPetty: (r) => req('POST', '/technician/petty-cash/requests', r),
    submitWeek: () => req('POST', '/technician/petty-cash/weekly-invoices'),
    catalog: () => req('GET', '/technician/catalog'),
    translate: async (text, to) => (await req<{ text: string }>('POST', '/technician/translate', { text, to })).text,
    stockRequests: () => req('GET', '/technician/stock-requests'),
    requestStock: (lines, note) => req('POST', '/technician/stock-requests', { lines, note }),
    receiveStock: (id) => req('POST', `/technician/stock-requests/${id}/receive`),
    alerts: () => req('GET', '/technician/alerts'),
    ackAlert: (id) => req('POST', `/technician/alerts/${id}/ack`),
    readAlerts: () => req('POST', '/technician/alerts/read'),
    attendance: () => req('GET', '/technician/attendance'),
    punch: (kind, km, photo) => req('POST', '/technician/attendance/punch', { kind, km, photo }),
    myTools: () => req('GET', '/technician/tools'),
    toolRequests: () => req('GET', '/technician/tool-requests'),
    requestTool: (r) => req('POST', '/technician/tool-requests', r),
    cancelToolRequest: (id) => req('POST', `/technician/tool-requests/${id}/cancel`),
    confirmTool: (id) => req('POST', `/technician/tools/${id}/confirm`),
    reportToolDamaged: (id) => req('POST', `/technician/tools/${id}/damaged`),
    readInvoice: (photos) => req('POST', '/technician/expenses/read', { photos }),
    violations: () => req('GET', '/technician/violations'),
    respondViolation: (id, agree, reason) => req('POST', `/technician/violations/${id}/respond`, { agree, reason }),
    library: (q) => req('GET', `/technician/library?q=${encodeURIComponent(q)}`),
    helpRequests: () => req('GET', '/technician/help'),
    askHelp: (r) => req('POST', '/technician/help', r),
    drive: () => req('GET', '/technician/drive'),
    requestDrive: () => req('POST', '/technician/drive/request'),
    respondDrive: (id, approve, odo, loc) => req('POST', `/technician/drive/${id}/respond`, { approve, odo, ...loc }),
    cancelDrive: (id) => req('POST', `/technician/drive/${id}/cancel`),
    expenses: () => req('GET', '/technician/expenses'),
    submitExpense: (e) => req('POST', '/technician/expenses', e),
    submitSupplier: (s) => req('POST', '/technician/suppliers', s),
    registerPush: (t) => req('POST', '/technician/devices', { token: t }),
  };
}
