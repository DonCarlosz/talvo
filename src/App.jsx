import React, { useEffect, useState } from 'react';
import { CreditCard, LogOut, PlusCircle, ShieldCheck, Wallet } from 'lucide-react';
import { talvoApi } from './lib/api.js';
import { useLivePolling } from './lib/useLivePolling.js';
import { connectSolanaWallet, disconnectSolanaWallet, shortAddress } from './lib/wallet.js';
import { CheckoutView } from './components/CheckoutView.jsx';
import { CreateInvoiceView } from './components/CreateInvoiceView.jsx';
import { TokenCheckView } from './components/TokenCheckView.jsx';

export default function App() {
  const params = new URLSearchParams(window.location.search);
  const pathMatch = window.location.pathname.match(/^\/pay\/([^/]+)$/);
  const urlInvoice = params.get('invoice') || (pathMatch ? decodeURIComponent(pathMatch[1]) : null);
  const urlCheckMint = params.get('checkMint') || params.get('mint');

  const [tab, setTab] = useState(urlCheckMint ? 'check' : 'pay');
  const [config, setConfig] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [activeInvoiceId, setActiveInvoiceId] = useState(urlInvoice || 'lagos-brand-kit');
  const [wallet, setWallet] = useState(null);
  const [walletToast, setWalletToast] = useState('');

  const refreshInvoices = async ({ isInitial = false } = {}) => {
    try {
      const res = await talvoApi.listInvoices();
      const list = res.invoices || [];
      setInvoices(list);
      if (isInitial && !urlInvoice && list.length > 0) {
        setActiveInvoiceId(list[0].id);
      }
      return true;
    } catch {
      return false;
    }
  };

  useEffect(() => {
    talvoApi.getConfig().then(setConfig).catch(() => {});
    refreshInvoices({ isInitial: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLivePolling(() => refreshInvoices({ isInitial: false }), {
    intervalMs: 20_000,
    enabled: true,
  });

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

  function handleInvoiceCreated(newInvoice) {
    setInvoices((prev) => [newInvoice, ...prev.filter((i) => i.id !== newInvoice.id)]);
    setActiveInvoiceId(newInvoice.id);
    setTab('pay');
  }

  function handleInvoicePaid(updated) {
    setInvoices((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F9F8] text-[#0F1F1C]">
      {/* Full-Width Responsive Porcelain Mint Navbar */}
      <header className="sticky top-0 z-30 border-b border-[#DCE7E3] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-10">
          <div className="flex items-center gap-3">
            <img src="/talvo-blink-icon.svg" alt="Talvo" className="h-9 w-9 rounded-xl shadow-xs" />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-lg font-extrabold tracking-tight text-[#0F1F1C]">Talvo</span>
                <span className="hidden rounded-full bg-[#ECF4F1] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#059669] sm:inline-block">
                  Solana Pay · Any Token
                </span>
              </div>
              <p className="hidden text-[11px] text-[#526863] md:block">
                Multi-fiat checkout with RWA-aware token safety shield
              </p>
            </div>
          </div>

          <nav className="flex items-center rounded-2xl border border-[#DCE7E3] bg-[#F6F9F8] p-1">
            {[
              { id: 'pay', label: 'Pay', Icon: CreditCard },
              { id: 'create', label: 'Create Link', Icon: PlusCircle },
              { id: 'check', label: 'Token Check', Icon: ShieldCheck },
            ].map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
                  tab === id
                    ? 'bg-[#059669] text-white shadow-xs'
                    : 'text-[#526863] hover:bg-[#ECF4F1] hover:text-[#0F1F1C]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            {wallet ? (
              <button
                type="button"
                onClick={handleDisconnectWallet}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#059669]/30 bg-[#ECF4F1] px-3.5 py-2 font-mono text-xs font-semibold text-[#0F1F1C] hover:bg-[#DCECE6] cursor-pointer"
                title="Click to disconnect"
              >
                <span className="h-2 w-2 rounded-full bg-[#059669]" />
                {shortAddress(wallet.publicKey)}
                <LogOut className="h-3 w-3 opacity-60" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleConnectWallet}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE7E3] bg-white px-4 py-2 text-xs font-bold text-[#0F1F1C] shadow-2xs transition hover:border-[#059669] hover:bg-[#ECF4F1] cursor-pointer"
              >
                <Wallet className="h-3.5 w-3.5 text-[#059669]" />
                Connect Wallet
              </button>
            )}
          </div>
        </div>
      </header>

      {walletToast && (
        <div className="mx-auto mt-3 w-full max-w-[1440px] px-4 sm:px-6 lg:px-10">
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900">
            {walletToast}
          </div>
        </div>
      )}

      {/* Full-Width Responsive Workspace */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
        {tab === 'pay' && (
          <CheckoutView
            config={config}
            invoices={invoices}
            activeInvoiceId={activeInvoiceId}
            onSelectInvoice={setActiveInvoiceId}
            wallet={wallet}
            onConnectWallet={handleConnectWallet}
            onInvoicePaid={handleInvoicePaid}
          />
        )}
        {tab === 'create' && (
          <CreateInvoiceView config={config} wallet={wallet} onCreated={handleInvoiceCreated} />
        )}
        {tab === 'check' && <TokenCheckView initialMint={urlCheckMint || ''} />}
      </main>

      {/* Full-Width Persistent Footer with Mandatory CoinGecko Attribution */}
      <footer className="border-t border-[#DCE7E3] bg-white py-6">
        <div className="mx-auto w-full max-w-[1440px] px-4 text-xs text-[#526863] sm:px-6 lg:px-10">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-bold text-[#0F1F1C]">Talvo</span>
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
              <span className="text-[#DCE7E3]">·</span>
              <a
                href="https://www.geckoterminal.com"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#0F1F1C]"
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
