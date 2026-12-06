// Frontend talks ONLY to Talvo's backend proxy (never holds any CoinGecko API key!)
const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

async function apiJson(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || data.message || `Request failed (${res.status})`);
  }
  return data;
}

export const talvoApi = {
  getConfig: () => apiJson('/api/config'),
  getFxPreview: ({ fiatAmount, fiatCode }) => {
    const sp = new URLSearchParams({
      fiatAmount: String(fiatAmount),
      fiatCode: String(fiatCode || 'NGN'),
    });
    return apiJson(`/api/fx-preview?${sp.toString()}`);
  },
  listInvoices: () => apiJson('/api/invoices'),
  getInvoice: (id, invoiceToken = '') => {
    const sp = new URLSearchParams();
    if (invoiceToken) sp.set('d', invoiceToken);
    const qs = sp.toString();
    return apiJson(`/api/invoices/${encodeURIComponent(id)}${qs ? `?${qs}` : ''}`);
  },
  createInvoice: (payload) => apiJson('/api/invoices', { method: 'POST', body: JSON.stringify(payload) }),
  getCheckoutQuote: ({ invoiceId, invoiceToken = '', fiatAmount, fiatCode, payMint, strict = true }) => {
    const sp = new URLSearchParams();
    if (invoiceId) sp.set('invoiceId', invoiceId);
    if (invoiceToken) sp.set('d', invoiceToken);
    if (fiatAmount) sp.set('fiatAmount', String(fiatAmount));
    if (fiatCode) sp.set('fiatCode', fiatCode);
    if (payMint) sp.set('payMint', payMint);
    sp.set('strict', String(strict));
    return apiJson(`/api/checkout/quote?${sp.toString()}`);
  },
  checkToken: (mint) => apiJson(`/api/token-check/${encodeURIComponent(mint)}`),
  getFreshRiskySample: () => apiJson('/api/fresh-risky-sample'),
  prepareSettlement: (payload) =>
    apiJson('/api/settlement/prepare', { method: 'POST', body: JSON.stringify(payload) }),
  confirmSettlement: (payload) =>
    apiJson('/api/settlement/confirm', { method: 'POST', body: JSON.stringify(payload) }),
};
