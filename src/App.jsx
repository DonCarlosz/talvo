import React, { useEffect, useState } from 'react';
import { CreditCard, LogOut, PlusCircle, ShieldCheck, Wallet } from 'lucide-react';
import { talvoApi } from './lib/api.js';
import { connectSolanaWallet, disconnectSolanaWallet, shortAddress } from './lib/wallet.js';
import { CheckoutView } from './components/CheckoutView.jsx';
import { CreateInvoiceView } from './components/CreateInvoiceView.jsx';
import { TokenCheckView } from './components/TokenCheckView.jsx';

export default function App() {
  const params = new URLSearchParams(window.location.search);
  const pathMatch = window.location.pathname.match(/^\/pay\/([^/]+)$/);
  const urlInvoice = params.get('invoice') || (pathMatch ? decodeURIComponent(pathMatch[1]) : null);
  const urlCheckMint = params.get('checkMint');

  const [tab, setTab] = useState(urlCheckMint ? 'check' : 'pay');
  const [config, setConfig] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [activeInvoiceId, setActiveInvoiceId] = useState(urlInvoice || 'lagos-brand-kit');
  const [wallet, setWallet] = useState(null);
  const [walletToast, setWalletToast] = useState('');

  useEffect(() => {
    talvoApi.getConfig().then(setConfig).catch(() => {});
    talvoApi
      .listInvoices()
      .then((res) => {
        const list = res.invoices || [];
        setInvoices(list);
        if (!urlInvoice && list.length > 0) {
          setActiveInvoiceId(list[0].id);
        }
      })
      .catch(() => {});
  }, []);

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
    <div className="min-h-screen flex flex-col">
      {/* Crisp minimal Stripe-like Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-[#FAF9F6]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <img src="/talvo-blink-icon.svg" alt="Talvo" className="h-8 w-8 rounded-xl shadow-xs" />
            <div>
              <span className="text-base font-extrabold tracking-tight text-slate-900">Talvo</span>
              <span className="ml-2 hidden rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-800 sm:inline-block">
                Solana Pay · Any Token
              </span>
            </div>
          </div>

          <nav className="flex items-center rounded-2xl border border-slate-200/90 bg-white p-1 shadow-2xs">
            {[
              { id: 'pay', label: 'Pay', Icon: CreditCard },
              { id: 'create', label: 'Create Link', Icon: PlusCircle },
              { id: 'check', label: 'Token Check', Icon: ShieldCheck },
            ].map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                  tab === id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </nav>

          <div>
            {wallet ? (
              <button
                type="button"
                onClick={handleDisconnectWallet}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 font-mono text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                title="Click to disconnect"
              >
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                {shortAddress(wallet.publicKey)}
                <LogOut className="h-3 w-3 opacity-60" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleConnectWallet}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 shadow-2xs hover:bg-slate-50"
              >
                <Wallet className="h-3.5 w-3.5 text-emerald-600" />
                Connect Wallet
              </button>
            )}
          </div>
        </div>
      </header>

      {walletToast && (
        <div className="mx-auto mt-3 max-w-2xl px-4">
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900">
            {walletToast}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8">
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

      {/* Clean Persistent Footer with Mandatory CoinGecko API Attribution */}
      <footer className="border-t border-slate-200/70 bg-white/70 py-5">
        <div className="mx-auto max-w-4xl px-4 text-xs text-slate-500">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-800">Talvo</span>
              <span>·</span>
              <span>Part of the open-source Qelvo Solana ecosystem</span>
            </div>
            <div className="flex items-center gap-2">
              <a
                href="https://www.coingecko.com/en/api"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-emerald-700 hover:underline"
              >
                Data by CoinGecko API
              </a>
              <span>·</span>
              <a
                href="https://www.geckoterminal.com"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-slate-800"
              >
                GeckoTerminal
              </a>
            </div>
          </div>
          <p className="mt-2 text-[11px] text-slate-400">
            {config?.disclaimer ||
              'Safety verdicts, risk scores, and checkout blocks are computed by Talvo from live CoinGecko API market data and are not official CoinGecko fields or financial advice.'}
          </p>
        </div>
      </footer>
    </div>
  );
}
