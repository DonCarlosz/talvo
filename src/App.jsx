import React, { useEffect, useState } from 'react';
import { CreditCard, LogOut, Menu, PlusCircle, ShieldCheck, Wallet, X } from 'lucide-react';
import { talvoApi } from './lib/api.js';
import { useLivePolling } from './lib/useLivePolling.js';
import {
  connectSolanaWallet,
  disconnectSolanaWallet,
  eagerReconnectSolanaWallet,
  shortAddress,
  subscribeSolanaWalletEvents,
} from './lib/wallet.js';
import { parseTalvoRoute, syncTalvoUrl } from './lib/router.js';
import { CheckoutView } from './components/CheckoutView.jsx';
import { CreateInvoiceView } from './components/CreateInvoiceView.jsx';
import { TokenCheckView } from './components/TokenCheckView.jsx';

const LOCAL_INVOICES_KEY = 'talvo_local_invoices_v1';

function loadLocalInvoices() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = JSON.parse(window.localStorage.getItem(LOCAL_INVOICES_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function saveLocalInvoices(items) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_INVOICES_KEY, JSON.stringify((items || []).slice(0, 20)));
  } catch {
    // ignore storage quota errors
  }
}

function mergeInvoices(serverList, localList) {
  const byId = new Map();
  for (const item of localList || []) {
    if (item?.id) byId.set(item.id, item);
  }
  for (const item of serverList || []) {
    if (!item?.id) continue;
    const prev = byId.get(item.id);
    // Preserve verified local receipt if Render spun down and reset server state
    if (prev?.status === 'PAID' && prev?.receipt && item.status !== 'PAID') {
      byId.set(item.id, { ...item, status: 'PAID', receipt: prev.receipt });
    } else {
      byId.set(item.id, item);
    }
  }
  return [...byId.values()].sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0));
}

export default function App() {
  const initialRoute = parseTalvoRoute(window.location.pathname, window.location.search);

  const [tab, setTab] = useState(initialRoute.tab);
  const [config, setConfig] = useState(null);
  const [invoices, setInvoices] = useState(() => loadLocalInvoices());
  const [activeInvoiceId, setActiveInvoiceId] = useState(initialRoute.invoiceId);
  const [activeInvoiceToken, setActiveInvoiceToken] = useState(initialRoute.invoiceToken || '');
  const [activePayMint, setActivePayMint] = useState(initialRoute.payMint);
  const [activeCheckMint, setActiveCheckMint] = useState(initialRoute.checkMint);
  const [createdInvoiceId, setCreatedInvoiceId] = useState(initialRoute.createdId);
  const [createdInvoiceToken, setCreatedInvoiceToken] = useState(initialRoute.createdToken || '');
  const [wallet, setWallet] = useState(null);
  const [walletToast, setWalletToast] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Normalize legacy deep links (?checkMint=...) to canonical routes without losing view context
  useEffect(() => {
    if (initialRoute.needsNormalize) {
      syncTalvoUrl(initialRoute, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep browser Back/Forward buttons and hard refreshes 100% in sync with app state
  useEffect(() => {
    const handlePopState = () => {
      const next = parseTalvoRoute(window.location.pathname, window.location.search);
      setTab(next.tab);
      if (next.tab === 'pay') {
        setActiveInvoiceId(next.invoiceId);
        setActiveInvoiceToken(next.invoiceToken || '');
        setActivePayMint(next.payMint);
      } else if (next.tab === 'check') {
        setActiveCheckMint(next.checkMint);
      } else if (next.tab === 'create') {
        setCreatedInvoiceId(next.createdId);
        setCreatedInvoiceToken(next.createdToken || '');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Silently reconnect trusted wallet on full page refresh
  useEffect(() => {
    let active = true;
    eagerReconnectSolanaWallet().then((reconnected) => {
      if (active && reconnected) setWallet(reconnected);
    });
    return () => {
      active = false;
    };
  }, []);

  // React immediately to Phantom/Solflare account switch or disconnect
  useEffect(() => {
    if (!wallet?.provider) return undefined;
    return subscribeSolanaWalletEvents(wallet.provider, {
      onAccountChanged: (nextPublicKey) => {
        setWallet((prev) => (prev ? { ...prev, publicKey: nextPublicKey } : prev));
      },
      onDisconnect: () => {
        setWallet(null);
      },
    });
  }, [wallet?.provider]);

  const refreshInvoices = async () => {
    try {
      const res = await talvoApi.listInvoices();
      const list = res.invoices || [];
      setInvoices((prev) => {
        const merged = mergeInvoices(list, prev);
        saveLocalInvoices(merged);
        return merged;
      });
      return true;
    } catch {
      return false;
    }
  };

  useEffect(() => {
    talvoApi.getConfig().then(setConfig).catch(() => {});
    refreshInvoices();
  }, []);

  useLivePolling(refreshInvoices, {
    intervalMs: 20_000,
    enabled: true,
  });

  function navigateToTab(nextTab) {
    setMobileMenuOpen(false);
    setTab(nextTab);
    syncTalvoUrl({
      tab: nextTab,
      invoiceId: activeInvoiceId,
      invoiceToken: activeInvoiceToken,
      payMint: activePayMint,
      checkMint: activeCheckMint,
      createdId: createdInvoiceId,
      createdToken: createdInvoiceToken,
    });
  }

  function handleLogoHome(e) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    const homeInvoiceId = invoices[0]?.id || 'london-coffee';
    const homeToken = invoices[0]?.shareToken || '';
    setMobileMenuOpen(false);
    setTab('pay');
    setActiveInvoiceId(homeInvoiceId);
    setActiveInvoiceToken(homeToken);
    setActivePayMint('');
    syncTalvoUrl({ tab: 'pay', invoiceId: homeInvoiceId, invoiceToken: homeToken, payMint: '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleSelectInvoice(nextId) {
    const found = invoices.find((i) => i.id === nextId);
    const nextToken = found?.shareToken || '';
    setActiveInvoiceId(nextId);
    setActiveInvoiceToken(nextToken);
    syncTalvoUrl({ tab: 'pay', invoiceId: nextId, invoiceToken: nextToken, payMint: activePayMint });
  }

  function handlePayMintChange(nextMint) {
    setActivePayMint(nextMint);
    syncTalvoUrl(
      { tab: 'pay', invoiceId: activeInvoiceId, invoiceToken: activeInvoiceToken, payMint: nextMint },
      { replace: true }
    );
  }

  function handleCheckMintChange(nextMint) {
    setActiveCheckMint(nextMint);
    syncTalvoUrl({ tab: 'check', checkMint: nextMint }, { replace: true });
  }

  function handleCreatedInvoiceChange(nextCreatedId, nextCreatedToken = '') {
    setCreatedInvoiceId(nextCreatedId || '');
    setCreatedInvoiceToken(nextCreatedToken || '');
    syncTalvoUrl(
      { tab: 'create', createdId: nextCreatedId || '', createdToken: nextCreatedToken || '' },
      { replace: true }
    );
  }

  async function handleConnectWallet() {
    setWalletToast('');
    try {
      const connected = await connectSolanaWallet();
      setWallet(connected);
      return connected;
    } catch (err) {
      setWalletToast(err.message);
      setTimeout(() => setWalletToast(''), 5000);
      return null;
    }
  }

  async function handleDisconnectWallet() {
    if (wallet?.provider) await disconnectSolanaWallet(wallet.provider);
    setWallet(null);
  }

  function handleInvoiceSaved(newInvoice) {
    if (!newInvoice?.id) return;
    setInvoices((prev) => {
      const next = [newInvoice, ...prev.filter((i) => i.id !== newInvoice.id)];
      saveLocalInvoices(next);
      return next;
    });
  }

  function handleInvoiceCreated(newInvoice) {
    handleInvoiceSaved(newInvoice);
    setActiveInvoiceId(newInvoice.id);
    setActiveInvoiceToken(newInvoice.shareToken || '');
    setCreatedInvoiceId('');
    setCreatedInvoiceToken('');
    setTab('pay');
    syncTalvoUrl({
      tab: 'pay',
      invoiceId: newInvoice.id,
      invoiceToken: newInvoice.shareToken || '',
      payMint: activePayMint,
    });
  }

  function handleInvoicePaid(updated) {
    setInvoices((prev) => {
      const exists = prev.some((i) => i.id === updated.id);
      const next = exists ? prev.map((i) => (i.id === updated.id ? updated : i)) : [updated, ...prev];
      saveLocalInvoices(next);
      return next;
    });
  }

  const navTabs = [
    { id: 'pay', label: 'Pay', Icon: CreditCard },
    { id: 'create', label: 'Create Link', Icon: PlusCircle },
    { id: 'check', label: 'Token Check', Icon: ShieldCheck },
  ];

  return (
    <div className="min-h-screen flex flex-col overflow-x-clip bg-[#F5F8F7] text-[#0B1F1A]">
      {/* Crisp Flat Consumer Fintech Navbar (Zero Shadows, Porcelain Mint + Deep Forest) */}
      <header className="sticky top-0 z-30 border-b border-[#D9E5E0] bg-white">
        <div className="mx-auto flex h-14 w-full max-w-[1320px] items-center justify-between gap-3 px-4 sm:h-16 sm:px-6 lg:px-8">
          <div className="flex items-center gap-6">
            <a
              href="/pay/london-coffee"
              onClick={handleLogoHome}
              className="group flex shrink-0 items-center gap-2.5 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#059669]"
              title="Return to Talvo Checkout"
            >
              <img
                src="/talvo-blink-icon.svg"
                alt="Talvo"
                className="h-8 w-8 rounded-lg transition-transform group-hover:scale-[1.03] sm:h-9 sm:w-9"
              />
              <span className="text-[19px] font-extrabold tracking-[-0.03em] text-[#0B1F1A]">Talvo</span>
            </a>

            <div className="hidden h-5 w-px bg-[#E1ECE7] md:block" />

            <nav className="hidden items-center gap-1 md:flex">
              {navTabs.map(({ id, label, Icon }) => {
                const active = tab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => navigateToTab(id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-bold transition cursor-pointer ${
                      active
                        ? 'bg-[#EBF5F1] text-[#0B1F1A]'
                        : 'text-[#526863] hover:bg-[#F5F8F7] hover:text-[#0B1F1A]'
                    }`}
                  >
                    <Icon className={`h-3.5 w-3.5 ${active ? 'text-[#059669]' : 'text-[#6C827C]'}`} />
                    {label}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {wallet ? (
              <button
                type="button"
                onClick={handleDisconnectWallet}
                className="inline-flex items-center gap-2 rounded-xl border border-[#BFE0D3] bg-[#EBF5F1] px-3 py-1.5 font-mono text-xs font-semibold text-[#0B1F1A] transition hover:border-[#059669] sm:px-3.5 sm:py-2 cursor-pointer"
                title="Click to disconnect Solana wallet"
              >
                <span className="h-2 w-2 rounded-full bg-[#059669]" />
                <span>{shortAddress(wallet.publicKey)}</span>
                <LogOut className="hidden h-3 w-3 text-[#526863] sm:inline" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleConnectWallet}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1F1A] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#16342C] sm:px-4 cursor-pointer"
              >
                <Wallet className="h-3.5 w-3.5 text-[#34D399]" />
                <span className="sm:hidden">Connect</span>
                <span className="hidden sm:inline">Connect Wallet</span>
              </button>
            )}

            <button
              type="button"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#D9E5E0] bg-white text-[#0B1F1A] transition hover:border-[#059669] md:hidden cursor-pointer"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Clean Collapsible Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-[#D9E5E0] bg-white px-4 py-3 md:hidden">
            <nav className="grid grid-cols-1 gap-1.5">
              {navTabs.map(({ id, label, Icon }) => {
                const active = tab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => navigateToTab(id)}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-xs font-bold transition cursor-pointer ${
                      active
                        ? 'bg-[#EBF5F1] text-[#0B1F1A]'
                        : 'bg-[#F5F8F7] text-[#3B524D] hover:bg-[#EBF5F1]'
                    }`}
                  >
                    <Icon className={`h-4 w-4 ${active ? 'text-[#059669]' : 'text-[#526863]'}`} />
                    {label}
                  </button>
                );
              })}
            </nav>
          </div>
        )}
      </header>

      {walletToast && (
        <div className="mx-auto mt-3 w-full max-w-[1320px] px-4 sm:px-6 lg:px-8">
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900">
            {walletToast}
          </div>
        </div>
      )}

      {/* Balanced Consumer Fintech Workspace */}
      <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-5 sm:px-6 sm:py-7 lg:px-8">
        {tab === 'pay' && (
          <CheckoutView
            config={config}
            invoices={invoices}
            activeInvoiceId={activeInvoiceId}
            activeInvoiceToken={activeInvoiceToken}
            initialPayMint={activePayMint}
            onPayMintChange={handlePayMintChange}
            onSelectInvoice={handleSelectInvoice}
            onOpenCreateLink={() => navigateToTab('create')}
            wallet={wallet}
            onConnectWallet={handleConnectWallet}
            onInvoicePaid={handleInvoicePaid}
          />
        )}
        {tab === 'create' && (
          <CreateInvoiceView
            config={config}
            wallet={wallet}
            initialCreatedId={createdInvoiceId}
            initialCreatedToken={createdInvoiceToken}
            onConnectWallet={handleConnectWallet}
            onCreatedIdChange={handleCreatedInvoiceChange}
            onInvoiceSaved={handleInvoiceSaved}
            onCreated={handleInvoiceCreated}
          />
        )}
        {tab === 'check' && (
          <TokenCheckView
            initialMint={activeCheckMint}
            onMintChange={handleCheckMintChange}
          />
        )}
      </main>

      {/* Clean Persistent Footer with Mandatory CoinGecko Attribution */}
      <footer className="border-t border-[#D9E5E0] bg-white py-5">
        <div className="mx-auto w-full max-w-[1320px] px-4 text-xs text-[#526863] sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-bold text-[#0B1F1A]">Talvo</span>
              <span>·</span>
              <span>Part of the open-source Qelvo Solana ecosystem</span>
            </div>
            <div className="flex items-center gap-3">
              <a
                href="https://www.coingecko.com/en/api"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#059669] hover:underline"
              >
                Data by CoinGecko API
              </a>
              <span className="text-[#D9E5E0]">·</span>
              <a
                href="https://www.geckoterminal.com"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#0B1F1A]"
              >
                GeckoTerminal
              </a>
            </div>
          </div>
          <p className="mt-2 text-[11px] text-[#526863]/85">
            {config?.disclaimer ||
              'Safety verdicts, risk scores, and checkout blocks are computed by Talvo from live CoinGecko API market data and are not official CoinGecko fields or financial advice.'}
          </p>
        </div>
      </footer>
    </div>
  );
}
