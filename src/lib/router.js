export const DEFAULT_INVOICE_ID = 'lagos-brand-kit';

export function parseTalvoRoute(pathname = '/', search = '') {
  const cleanPath = String(pathname || '/').replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(search || '');

  const payMatch = cleanPath.match(/^\/pay\/([^/]+)$/);
  if (payMatch) {
    return {
      tab: 'pay',
      invoiceId: decodeURIComponent(payMatch[1]),
      payMint: params.get('payMint') || '',
      checkMint: '',
      createdId: '',
      needsNormalize: false,
    };
  }

  if (cleanPath === '/create') {
    return {
      tab: 'create',
      invoiceId: DEFAULT_INVOICE_ID,
      payMint: '',
      checkMint: '',
      createdId: params.get('created') || '',
      needsNormalize: false,
    };
  }

  if (cleanPath === '/check') {
    return {
      tab: 'check',
      invoiceId: DEFAULT_INVOICE_ID,
      payMint: '',
      checkMint: params.get('mint') || params.get('checkMint') || '',
      createdId: '',
      needsNormalize: false,
    };
  }

  // Legacy query-based deep links (e.g. /?checkMint=... or /?mint=... or /?invoice=...)
  const legacyMint = params.get('checkMint') || params.get('mint') || '';
  if (legacyMint) {
    return {
      tab: 'check',
      invoiceId: DEFAULT_INVOICE_ID,
      payMint: '',
      checkMint: legacyMint,
      createdId: '',
      needsNormalize: true,
    };
  }

  const legacyInvoice = params.get('invoice') || '';
  if (legacyInvoice) {
    return {
      tab: 'pay',
      invoiceId: legacyInvoice,
      payMint: params.get('payMint') || '',
      checkMint: '',
      createdId: '',
      needsNormalize: true,
    };
  }

  return {
    tab: 'pay',
    invoiceId: DEFAULT_INVOICE_ID,
    payMint: params.get('payMint') || '',
    checkMint: '',
    createdId: '',
    needsNormalize: false,
  };
}

export function buildTalvoUrl({ tab = 'pay', invoiceId = DEFAULT_INVOICE_ID, payMint = '', checkMint = '', createdId = '' }) {
  if (tab === 'create') {
    const sp = new URLSearchParams();
    if (createdId) sp.set('created', createdId);
    const qs = sp.toString();
    return qs ? `/create?${qs}` : '/create';
  }
  if (tab === 'check') {
    const sp = new URLSearchParams();
    if (checkMint) sp.set('mint', checkMint);
    const qs = sp.toString();
    return qs ? `/check?${qs}` : '/check';
  }
  const sp = new URLSearchParams();
  if (payMint) sp.set('payMint', payMint);
  const qs = sp.toString();
  const safeId = encodeURIComponent(invoiceId || DEFAULT_INVOICE_ID);
  return qs ? `/pay/${safeId}?${qs}` : `/pay/${safeId}`;
}

export function syncTalvoUrl(route, { replace = false } = {}) {
  if (typeof window === 'undefined') return;
  const target = buildTalvoUrl(route);
  const current = `${window.location.pathname}${window.location.search}`;
  if (current === target) return;
  if (replace) {
    window.history.replaceState(null, '', target);
  } else {
    window.history.pushState(null, '', target);
  }
}
