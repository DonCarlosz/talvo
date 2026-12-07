import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Flame,
  Loader2,
  Lock,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { talvoApi } from '../lib/api.js';
import { shortAddress, signAndSendPreparedTx } from '../lib/wallet.js';
import { useLivePolling } from '../lib/useLivePolling.js';
import { LivePulseBar } from './LivePulseBar.jsx';
import { CoinGeckoAttribution } from './CoinGeckoAttribution.jsx';
import { BlinkPreviewModal } from './BlinkPreviewModal.jsx';

function fmtUsd(val) {
  const n = Number(val || 0);
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${Math.round(n).toLocaleString()}`;
}

export function CheckoutView({
  config,
  invoices,
  activeInvoiceId,
  activeInvoiceToken = '',
  initialPayMint = '',
  onPayMintChange,
  onSelectInvoice,
  onOpenCreateLink,
  wallet,
  onConnectWallet,
  onInvoicePaid,
}) {
  const [invoiceBundle, setInvoiceBundle] = useState(null);
  const [customOpenAmount, setCustomOpenAmount] = useState('');
  const [selectedMint, setSelectedMint] = useState(
    initialPayMint || 'So11111111111111111111111111111111111111112'
  );
  const [customMintInput, setCustomMintInput] = useState('');
  const [quoteData, setQuoteData] = useState(null);
  const [loadingQuote, setLoadingQuote] = useState(false);
  const [loadingRisky, setLoadingRisky] = useState(false);
  const [error, setError] = useState('');
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState('');
  const [copiedBlink, setCopiedBlink] = useState(false);
  const [blinkPreviewOpen, setBlinkPreviewOpen] = useState(false);
  const [pricePulse, setPricePulse] = useState('');
  const quoteReqIdRef = useRef(0);
  const prevPriceRef = useRef(null);

  const localInvoice = invoices.find((i) => i.id === activeInvoiceId);
  const resolvedToken = activeInvoiceToken || localInvoice?.shareToken || '';

  useEffect(() => {
    if (!activeInvoiceId) return;
    let cancelled = false;
    talvoApi
      .getInvoice(activeInvoiceId, resolvedToken)
      .then((data) => {
        if (!cancelled) setInvoiceBundle(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [activeInvoiceId, resolvedToken]);

  const serverInv = invoiceBundle?.invoice;
  const inv =
    serverInv && serverInv.status !== 'PAID' && localInvoice?.status === 'PAID' && localInvoice?.receipt
      ? { ...serverInv, status: 'PAID', receipt: localInvoice.receipt }
      : serverInv || localInvoice || null;

  useEffect(() => {
    if (inv?.openAmount) {
      setCustomOpenAmount(String(inv.fiatAmount || 15));
    } else {
      setCustomOpenAmount('');
    }
  }, [inv?.id, inv?.openAmount, inv?.fiatAmount]);

  const parsedCustomAmt = Number(customOpenAmount);
  const effectiveFiatAmount =
    inv?.openAmount && Number.isFinite(parsedCustomAmt) && parsedCustomAmt >= 0.01 && parsedCustomAmt <= 100_000_000
      ? Number(parsedCustomAmt.toFixed(2))
      : inv?.fiatAmount || 0;

  async function loadQuote(mint = selectedMint, { silent = false, amountOverride = null } = {}) {
    if (!activeInvoiceId || !mint) return false;
    const reqId = ++quoteReqIdRef.current;
    if (!silent) {
      setLoadingQuote(true);
      setError('');
      setPayError('');
      prevPriceRef.current = null;
    }
    const quoteFiatAmt =
      inv?.openAmount
        ? amountOverride ?? (Number.isFinite(parsedCustomAmt) && parsedCustomAmt >= 0.01 ? parsedCustomAmt : inv.fiatAmount)
        : undefined;
    try {
      const [data, freshBundle] = await Promise.all([
        talvoApi.getCheckoutQuote({
          invoiceId: activeInvoiceId,
          invoiceToken: resolvedToken,
          fiatAmount: quoteFiatAmt,
          payMint: mint,
        }),
        silent ? talvoApi.getInvoice(activeInvoiceId, resolvedToken).catch(() => null) : Promise.resolve(null),
      ]);
      if (reqId !== quoteReqIdRef.current) return false;

      const nextPrice = data?.safety?.market?.priceUsd;
      if (silent && prevPriceRef.current != null && nextPrice != null && nextPrice !== prevPriceRef.current) {
        setPricePulse(nextPrice > prevPriceRef.current ? 'up' : 'down');
        setTimeout(() => setPricePulse(''), 1400);
      }
      if (nextPrice != null) prevPriceRef.current = nextPrice;

      setQuoteData(data);
      if (freshBundle) {
        setInvoiceBundle(freshBundle);
        if (freshBundle.invoice?.status === 'PAID' && inv?.status !== 'PAID') {
          onInvoicePaid?.(freshBundle.invoice);
        }
      }
      if (!silent) livePoll.markUpdated();
      return true;
    } catch (err) {
      if (reqId !== quoteReqIdRef.current) return false;
      if (!silent) {
        setQuoteData(null);
        setError(err.message);
      }
      return false;
    } finally {
      if (!silent && reqId === quoteReqIdRef.current) {
        setLoadingQuote(false);
      }
    }
  }

  const livePoll = useLivePolling(() => loadQuote(selectedMint, { silent: true }), {
    intervalMs: 15_000,
    enabled: Boolean(activeInvoiceId && selectedMint && !paying && inv?.status !== 'PAID'),
  });

  useEffect(() => {
    if (initialPayMint && initialPayMint !== selectedMint) {
      setSelectedMint(initialPayMint);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPayMint]);

  useEffect(() => {
    loadQuote(selectedMint, { silent: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeInvoiceId, selectedMint]);

  useEffect(() => {
    if (!inv?.openAmount) return undefined;
    const amt = Number(customOpenAmount);
    if (!Number.isFinite(amt) || amt < 0.01) return undefined;
    const t = setTimeout(() => {
      loadQuote(selectedMint, { silent: false, amountOverride: amt });
    }, 320);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customOpenAmount, inv?.openAmount]);

  function selectPayToken(mint) {
    setSelectedMint(mint);
    onPayMintChange?.(mint);
  }

  async function handleTestRiskyPool() {
    setLoadingRisky(true);
    setError('');
    try {
      const sample = await talvoApi.getFreshRiskySample();
      setCustomMintInput(sample.mint);
      selectPayToken(sample.mint);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingRisky(false);
    }
  }

  function handleApplyCustomMint(e) {
    e.preventDefault();
    const cleaned = customMintInput.trim();
    if (cleaned.length >= 32) {
      selectPayToken(cleaned);
    }
  }

  async function handlePayWithWallet() {
    if (!invoiceBundle?.invoice || !quoteData?.accepted) return;
    setPayError('');
    setPaying(true);
    try {
      let activeWallet = wallet;
      if (!activeWallet) {
        activeWallet = await onConnectWallet();
      }
      if (!activeWallet?.publicKey) {
        setPaying(false);
        return;
      }

      const activeInv = invoiceBundle.invoice;
      const amtToSettle = activeInv.openAmount ? effectiveFiatAmount : activeInv.fiatAmount;
      const fiatDisplay = `${quoteData.fx.fiat.symbol}${amtToSettle.toLocaleString()} ${activeInv.fiatCode}`;
      const prepared = await talvoApi.prepareSettlement({
        invoiceId: activeInv.id,
        invoiceToken: resolvedToken || activeInv.shareToken || '',
        payerAddress: activeWallet.publicKey,
        paySymbol: quoteData.payAmount.symbol,
        fiatDisplay,
        customFiatAmount: activeInv.openAmount ? amtToSettle : null,
        solEquivalent: quoteData.fx.settlement.solEquivalent,
      });

      const signature = await signAndSendPreparedTx(activeWallet.provider, prepared.transactionBase64);

      const confirmed = await talvoApi.confirmSettlement({
        invoiceId: activeInv.id,
        invoiceToken: resolvedToken || activeInv.shareToken || '',
        signature,
        payerAddress: activeWallet.publicKey,
        paySymbol: quoteData.payAmount.symbol,
        payAmount: quoteData.payAmount.amount,
        usdcSettled: quoteData.fx.settlement.usdcAmount,
        fiatDisplay,
        devnetTransferSol: prepared.devnetTransferSol,
        memoText: prepared.memoText,
        demoMode: false,
      });

      setInvoiceBundle((prev) => (prev ? { ...prev, invoice: confirmed.invoice } : prev));
      onInvoicePaid?.(confirmed.invoice);
    } catch (err) {
      setPayError(err.message || 'Transaction cancelled or failed on Devnet.');
    } finally {
      setPaying(false);
    }
  }

  function handleCopyBlink() {
    if (!invoiceBundle?.blinkActionUrl) return;
    navigator.clipboard?.writeText(invoiceBundle.blinkActionUrl);
    setCopiedBlink(true);
    setTimeout(() => setCopiedBlink(false), 1800);
  }

  const popularTokens = config?.popularTokens || [];
  const safety = quoteData?.safety || null;
  const verdict = safety?.assessment?.verdict || 'CAUTION';
  const isSafe = verdict === 'SAFE' && quoteData?.accepted;
  const isBlocked = verdict === 'BLOCKED' || (quoteData && !quoteData.accepted);

  const verdictMeta = isBlocked
    ? {
        badge: 'bg-[#E11D48] text-white',
        text: 'text-[#E11D48]',
        tint: 'bg-rose-50/75 border-rose-200',
        label: 'Blocked to protect checkout',
        Icon: ShieldAlert,
      }
    : isSafe
      ? {
          badge: 'bg-[#059669] text-white',
          text: 'text-[#059669]',
          tint: 'bg-[#ECF4F1]/75 border-[#059669]/25',
          label: 'Safe to pay with',
          Icon: ShieldCheck,
        }
      : {
          badge: 'bg-[#D97706] text-white',
          text: 'text-[#D97706]',
          tint: 'bg-amber-50/75 border-amber-200',
          label: 'Use caution',
          Icon: AlertTriangle,
        };
  const VerdictIcon = verdictMeta.Icon;

  return (
    <div className="space-y-6">
      {/* FULL-WIDTH COMMAND BAND (Matches Nchedo & Oja Full-Width Architectural Rhythm, 100% Porcelain Mint) */}
      <section className="mint-card rounded-lg p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#059669]">
              PAY-WITH-ANY-TOKEN SOLANA CHECKOUT
            </div>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-[#0F1F1C] sm:text-3xl">
              Pay Any Local Fiat Bill With Any Safe Solana Token
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-[#526863]">
              Pick a live merchant invoice and any of 51M+ Solana tokens below. Talvo locks live CoinGecko FX rates,
              blocks illiquid or risky pools before checkout, and stamps a verified Solana Devnet settlement receipt.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <LivePulseBar />
            <button
              type="button"
              onClick={handleTestRiskyPool}
              disabled={loadingRisky}
              className="inline-flex items-center gap-1.5 rounded border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-[#E11D48] transition hover:bg-rose-100 disabled:opacity-60 cursor-pointer"
            >
              {loadingRisky ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Flame className="h-3.5 w-3.5" />}
              Test live risky pool
            </button>
          </div>
        </div>

        {/* Row 1: Full-Width Merchant Invoice Selector Strip */}
        <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {invoices.slice(0, 4).map((item) => {
            const active = item.id === activeInvoiceId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectInvoice(item.id)}
                className={`rounded border px-4 py-3 text-left transition cursor-pointer ${
                  active
                    ? 'border-[#059669] bg-[#059669] text-white'
                    : 'border-[#DCE7E3] bg-[#F6F9F8] text-[#0F1F1C] hover:border-[#059669] hover:bg-[#ECF4F1]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-extrabold">{item.merchantName}</span>
                  <div className="flex shrink-0 items-center gap-1">
                    {item.openAmount && (
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${
                          active ? 'bg-white/20 text-white' : 'bg-[#ECF4F1] text-[#059669]'
                        }`}
                      >
                        Open
                      </span>
                    )}
                    {item.status === 'PAID' && (
                      <CheckCircle2 className={`h-3.5 w-3.5 ${active ? 'text-emerald-100' : 'text-[#059669]'}`} />
                    )}
                  </div>
                </div>
                <div className={`mt-1 truncate text-[11px] ${active ? 'text-emerald-50' : 'text-[#526863]'}`}>
                  {item.itemTitle}
                </div>
                <div
                  className={`mt-2 flex items-baseline justify-between font-mono text-sm font-extrabold tabular-nums ${
                    active ? 'text-white' : 'text-[#0F1F1C]'
                  }`}
                >
                  <span>
                    {item.fiatAmount.toLocaleString()} {item.fiatCode}
                  </span>
                  <span className={`text-[10px] font-medium ${active ? 'text-emerald-100' : 'text-[#526863]'}`}>
                    {item.merchantCity.split(',')[0]}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Row 2: Payment Token Selector + Custom Mint Input (Unified Flat Band) */}
        <div className="mt-5 border-t border-[#DCE7E3] pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#526863]">
              Choose Solana Token to Pay With
            </span>
            {inv && !inv.openAmount && inv.status !== 'PAID' && (
              <span className="text-[11px] text-[#526863]">
                Merchant-locked invoice ·{' '}
                <button
                  type="button"
                  onClick={onOpenCreateLink}
                  className="font-bold text-[#059669] hover:underline cursor-pointer"
                >
                  Set your own price -&gt;
                </button>
              </span>
            )}
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-12">
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:col-span-7">
              {popularTokens.map((tok) => {
                const active = selectedMint === tok.mint;
                return (
                  <button
                    key={tok.mint}
                    type="button"
                    onClick={() => {
                      setCustomMintInput('');
                      selectPayToken(tok.mint);
                    }}
                    className={`flex flex-col items-start justify-between rounded border px-3 py-2 text-left transition cursor-pointer ${
                      active
                        ? 'border-[#059669] bg-[#ECF4F1] text-[#0F1F1C]'
                        : 'border-[#DCE7E3] bg-[#F6F9F8] text-[#0F1F1C] hover:border-[#059669] hover:bg-white'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span className="text-xs font-extrabold">{tok.symbol}</span>
                      {active && <span className="h-2 w-2 rounded-full bg-[#059669]" />}
                    </div>
                    <span className="mt-0.5 truncate text-[10px] font-medium text-[#526863]">{tok.badge}</span>
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleApplyCustomMint} className="flex flex-col gap-2 sm:flex-row lg:col-span-5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#526863]" />
                <input
                  type="text"
                  value={customMintInput}
                  onChange={(e) => setCustomMintInput(e.target.value)}
                  placeholder="Paste any Solana token mint (51M+ via CoinGecko)..."
                  className="h-full w-full rounded border border-[#DCE7E3] bg-[#F6F9F8] py-2.5 pl-9 pr-3 font-mono text-xs text-[#0F1F1C] placeholder:font-sans placeholder:text-[#526863]/70 focus:border-[#059669] focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="shrink-0 rounded border border-[#DCE7E3] bg-white px-4 py-2.5 text-xs font-bold text-[#0F1F1C] transition hover:border-[#059669] hover:bg-[#ECF4F1] cursor-pointer"
              >
                Quote Mint
              </button>
            </form>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-[#BE123C]">
          {error}
        </div>
      )}

      {/* FULL-WIDTH 4-COLUMN LIVE TELEMETRY STRIP (Zero Nested Cards, Instant Scannability) */}
      <div className="mint-card grid grid-cols-1 divide-y divide-[#DCE7E3] overflow-hidden rounded-lg sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
        {/* Metric 1: Merchant Bill (or Editable Open Amount) */}
        <div className="p-4 sm:border-b sm:border-r sm:border-[#DCE7E3] lg:border-b-0 lg:border-r-0">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#526863]">
              {inv?.openAmount ? 'Open Amount (Editable)' : 'Merchant Bill Due'}
            </span>
            {inv?.openAmount && (
              <span className="rounded bg-[#ECF4F1] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-[#059669]">
                Tip Mode
              </span>
            )}
          </div>
          {inv?.openAmount && inv.status !== 'PAID' ? (
            <div className="mt-1.5 space-y-1.5">
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-base font-extrabold text-[#526863]">
                  {quoteData?.fx?.fiat?.symbol || '$'}
                </span>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  value={customOpenAmount}
                  onChange={(e) => setCustomOpenAmount(e.target.value)}
                  aria-label="Custom payment amount"
                  className="w-28 rounded border border-[#059669]/50 bg-[#F6F9F8] px-2.5 py-1 font-mono text-lg font-extrabold text-[#0F1F1C] tabular-nums focus:border-[#059669] focus:bg-white focus:outline-none"
                />
                <span className="font-mono text-xs font-bold text-[#526863]">{inv.fiatCode}</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {[5, 15, 50, 100].map((presetAmt) => {
                  const scale = inv.fiatCode === 'NGN' ? 1000 : inv.fiatCode === 'JPY' ? 100 : 1;
                  const val = presetAmt * scale;
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setCustomOpenAmount(String(val))}
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold transition cursor-pointer ${
                        Number(customOpenAmount) === val
                          ? 'bg-[#059669] text-white'
                          : 'border border-[#DCE7E3] bg-[#F6F9F8] text-[#526863] hover:border-[#059669]'
                      }`}
                    >
                      {quoteData?.fx?.fiat?.symbol || ''}
                      {val.toLocaleString()}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <>
              <div className="mt-1 font-mono text-2xl font-extrabold tracking-tight text-[#0F1F1C] tabular-nums">
                {quoteData?.fx?.fiat?.symbol || ''}
                {inv ? effectiveFiatAmount.toLocaleString() : '...'}{' '}
                <span className="text-xs font-bold text-[#526863]">{inv?.fiatCode}</span>
              </div>
              <div className="mt-1 truncate text-[11px] text-[#526863]">
                {inv?.merchantName} · {inv?.merchantCity}
              </div>
            </>
          )}
        </div>

        {/* Metric 2: You Pay (Live Token Quote) */}
        <div className="p-4 sm:border-b sm:border-[#DCE7E3] lg:border-b-0">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#526863]">
              You Pay (Live Quote)
            </span>
            <button
              type="button"
              onClick={() => livePoll.triggerSync()}
              disabled={livePoll.isSyncing || loadingQuote}
              className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-[#059669] hover:underline disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-2.5 w-2.5 ${livePoll.isSyncing ? 'animate-spin' : ''}`} />
              Sync
            </button>
          </div>
          {loadingQuote || !quoteData ? (
            <div className="mt-2 flex items-center gap-1.5 text-xs text-[#526863]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#059669]" />
              Quoting live...
            </div>
          ) : (
            <>
              <div
                className={`mt-1 inline-block rounded font-mono text-2xl font-extrabold tracking-tight tabular-nums transition-colors duration-500 ${
                  pricePulse === 'up'
                    ? 'bg-emerald-100 text-[#047857]'
                    : pricePulse === 'down'
                      ? 'bg-rose-100 text-[#BE123C]'
                      : 'text-[#0F1F1C]'
                }`}
              >
                {quoteData.payAmount?.amount?.toLocaleString(undefined, { maximumFractionDigits: 4 })}{' '}
                <span className="text-xs font-bold text-[#059669]">{quoteData.payAmount?.symbol}</span>
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#526863] tabular-nums">
                {quoteData.safety?.market?.priceUsd > 0 ? (
                  <>
                    1 {quoteData.payAmount?.symbol} = $
                    {quoteData.safety.market.priceUsd < 0.01
                      ? quoteData.safety.market.priceUsd.toFixed(7)
                      : quoteData.safety.market.priceUsd.toFixed(4)}{' '}
                    <span
                      className={
                        quoteData.safety.market.priceChange24hPct >= 0 ? 'text-[#059669]' : 'text-[#E11D48]'
                      }
                    >
                      ({quoteData.safety.market.priceChange24hPct >= 0 ? '+' : ''}
                      {quoteData.safety.market.priceChange24hPct}%)
                    </span>
                  </>
                ) : (
                  'Live CoinGecko rate'
                )}
              </div>
            </>
          )}
        </div>

        {/* Metric 3: Merchant USDC Settlement + CoinGecko FX */}
        <div className="p-4 sm:border-r sm:border-[#DCE7E3] lg:border-r-0">
          <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#526863]">
            Merchant Settlement
          </div>
          <div className="mt-1 font-mono text-2xl font-extrabold tracking-tight text-[#059669] tabular-nums">
            {quoteData?.fx?.settlement ? `$${quoteData.fx.settlement.usdcAmount.toFixed(2)}` : '...'}{' '}
            <span className="text-xs font-bold text-[#526863]">USDC</span>
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#526863] tabular-nums">
            {quoteData?.fx?.rates
              ? `FX: 1 USDC = ${quoteData.fx.fiat.symbol}${quoteData.fx.rates.fiatPerUsdc.toLocaleString()} ${quoteData.fx.fiat.code}`
              : 'Live CoinGecko FX'}
          </div>
        </div>

        {/* Metric 4: Pre-Pay Token Safety Verdict */}
        <div className="p-4">
          <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#526863]">
            Pre-Pay Safety Shield
          </div>
          {loadingQuote || !safety ? (
            <div className="mt-2 flex items-center gap-1.5 text-xs text-[#526863]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#059669]" />
              Screening token...
            </div>
          ) : (
            <>
              <div className={`mt-1 flex items-center gap-1.5 font-mono text-2xl font-extrabold ${verdictMeta.text}`}>
                <VerdictIcon className="h-5 w-5 shrink-0" />
                <span>
                  {verdict} · {safety.assessment?.score}
                </span>
              </div>
              <div className="mt-1 truncate text-[11px] text-[#526863]">
                Liq {fmtUsd(safety.market?.totalReserveUsd)} ·{' '}
                {safety.security?.issuerAuthorityByDesign
                  ? 'Issuer-managed'
                  : safety.security?.mintAuthorityEnabled || safety.security?.freezeAuthorityEnabled
                    ? 'Active mint/freeze'
                    : 'Mint/Freeze revoked'}
              </div>
            </>
          )}
        </div>
      </div>

      {/* MAIN SEAMLESS SPLIT SHEET (Single Bordered Surface Divided Cleanly Instead of Nested Cards!) */}
      <section className="mint-card overflow-hidden rounded-lg">
        <div className="grid grid-cols-1 divide-y divide-[#DCE7E3] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
          {/* LEFT 7/12: Safety Audit + Settlement Execution (or Verified Devnet Receipt) */}
          <div className="divide-y divide-[#DCE7E3] lg:col-span-7">
            {inv?.status === 'PAID' && inv.receipt ? (
              <div className="space-y-5 p-5 sm:p-6">
                <div className="flex items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded bg-[#ECF4F1] text-[#059669]">
                    <CheckCircle2 className="h-6 w-6" />
                  </div>
                  <div>
                    <span className="inline-block rounded bg-[#059669] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wide text-white">
                      Verified on Solana Devnet
                    </span>
                    <h2 className="mt-1 text-xl font-extrabold text-[#0F1F1C]">What Just Happened On-Chain</h2>
                    <p className="mt-0.5 text-xs text-[#526863]">
                      {inv.receipt.fiatDisplay} settled as{' '}
                      <span className="font-mono font-bold text-[#0F1F1C]">
                        ${Number(inv.receipt.usdcSettled || 0).toFixed(2)} USDC
                      </span>{' '}
                      quoted via <span className="font-semibold text-[#0F1F1C]">{inv.receipt.paySymbol}</span>.
                    </p>
                  </div>
                </div>

                <div className="divide-y divide-[#DCE7E3] border-y border-[#DCE7E3] text-xs">
                  <div className="py-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#0F1F1C]">1. Devnet SOL Transfer</span>
                      <span className="font-mono font-bold text-[#059669]">
                        {inv.receipt.devnetTransferSol ?? 0.02} SOL sent
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#526863]">
                      Your wallet sent a real Devnet test transfer (capped at 0.02 SOL so faucet balances last) to
                      merchant{' '}
                      <span className="font-mono font-semibold text-[#0F1F1C]">
                        {shortAddress(inv.receipt.merchantWallet || inv.merchantWallet)}
                      </span>
                      .
                    </p>
                  </div>

                  <div className="py-3.5">
                    <div className="font-bold text-[#0F1F1C]">2. Permanent On-Chain Solana Memo</div>
                    <p className="mt-1 text-[11px] text-[#526863]">
                      Stamped exact CoinGecko fiat amount, payment token, and USDC settlement into Solana:
                    </p>
                    <code className="mt-2 block break-all rounded border border-[#DCE7E3] bg-[#F6F9F8] px-3 py-2 font-mono text-[10px] text-[#0F1F1C]">
                      {inv.receipt.memoText ||
                        `TALVO|inv:${inv.id}|fiat:${inv.receipt.fiatDisplay}|pay:${inv.receipt.paySymbol}|settle:USDC`}
                    </code>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 py-3.5 text-[11px]">
                    <span className="font-bold text-[#0F1F1C]">3. Devnet RPC Confirmation</span>
                    <span className="font-mono font-bold text-[#059669]">
                      {inv.receipt.verification?.confirmationStatus || 'confirmed'}
                      {inv.receipt.verification?.slot ? ` · Slot #${inv.receipt.verification.slot.toLocaleString()}` : ''}
                    </span>
                  </div>
                </div>

                {inv.receipt.signature && (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <a
                      href={inv.receipt.solscanUrl || `https://solscan.io/tx/${inv.receipt.signature}?cluster=devnet`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 rounded bg-[#059669] px-4 py-3 font-mono text-xs font-bold text-white transition hover:bg-[#047857]"
                    >
                      View on Solscan
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                    <a
                      href={
                        inv.receipt.solanaExplorerUrl ||
                        `https://explorer.solana.com/tx/${inv.receipt.signature}?cluster=devnet`
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 rounded border border-[#DCE7E3] bg-white px-4 py-3 font-mono text-xs font-bold text-[#0F1F1C] transition hover:border-[#059669]"
                    >
                      Solana Explorer
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                )}
              </div>
            ) : (
              <>
                {/* Top Half: Flat Pre-Pay Token Safety Breakdown (Zero Nested Mini-Cards) */}
                <div className="p-5 sm:p-6">
                  {loadingQuote || !quoteData ? (
                    <div className="flex items-center justify-center gap-2 py-12 text-sm font-medium text-[#526863]">
                      <Loader2 className="h-4 w-4 animate-spin text-[#059669]" />
                      Verifying CoinGecko FX, token safety, and Jupiter liquidity...
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          {safety.token?.imageUrl ? (
                            <img
                              src={safety.token.imageUrl}
                              alt={safety.token.symbol}
                              className="h-10 w-10 rounded-full border border-[#DCE7E3] bg-white object-cover"
                            />
                          ) : (
                            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#0F1F1C] font-mono text-xs font-bold text-white">
                              {(safety.token?.symbol || 'T').slice(0, 3)}
                            </div>
                          )}
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h2 className="text-base font-extrabold text-[#0F1F1C]">
                                {safety.token?.name} ({safety.token?.symbol})
                              </h2>
                              {safety.token?.isRwa && (
                                <span className="inline-flex items-center gap-1 rounded bg-[#0EA5E9]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#0369A1]">
                                  <Building2 className="h-3 w-3" />
                                  Verified RWA · {safety.token.rwaIssuer?.name}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[#526863]">{verdictMeta.label}</p>
                          </div>
                        </div>

                        <span
                          className={`inline-flex items-center gap-1 rounded px-3 py-1 font-mono text-xs font-bold ${verdictMeta.badge}`}
                        >
                          <VerdictIcon className="h-3.5 w-3.5" />
                          {verdict} · {safety.assessment?.score}/100
                        </span>
                      </div>

                      {quoteData.blockReason && isBlocked && (
                        <div className="rounded border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-[#BE123C]">
                          {quoteData.blockReason}
                        </div>
                      )}

                      {/* Clean Hairline Table Strip (NO Box-in-Box!) */}
                      <div className="grid grid-cols-2 divide-y divide-[#DCE7E3] border-y border-[#DCE7E3] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                        <div className="py-3 sm:pr-4">
                          <div className="font-mono text-[10px] font-bold uppercase text-[#526863]">Liquidity</div>
                          <div className="mt-0.5 font-mono text-sm font-extrabold text-[#0F1F1C] tabular-nums">
                            {fmtUsd(safety.market?.totalReserveUsd)}
                          </div>
                        </div>
                        <div className="py-3 pl-3 sm:px-4">
                          <div className="font-mono text-[10px] font-bold uppercase text-[#526863]">Top 10 Non-LP</div>
                          <div className="mt-0.5 font-mono text-sm font-extrabold text-[#0F1F1C] tabular-nums">
                            {safety.security?.top10ExclLpPct ?? 'N/A'}%
                          </div>
                        </div>
                        <div className="py-3 sm:px-4">
                          <div className="font-mono text-[10px] font-bold uppercase text-[#526863]">GT Score</div>
                          <div className="mt-0.5 font-mono text-sm font-extrabold text-[#0F1F1C] tabular-nums">
                            {safety.security?.gtScore != null ? `${safety.security.gtScore}/100` : 'N/A'}
                          </div>
                        </div>
                        <div className="py-3 pl-3 sm:pl-4">
                          <div className="font-mono text-[10px] font-bold uppercase text-[#526863]">Mint / Freeze</div>
                          <div className="mt-0.5 whitespace-nowrap font-mono text-sm font-extrabold text-[#0F1F1C]">
                            {safety.security?.issuerAuthorityByDesign
                              ? 'Issuer-managed'
                              : safety.security?.mintAuthorityEnabled || safety.security?.freezeAuthorityEnabled
                                ? 'Active risk'
                                : 'Revoked'}
                          </div>
                        </div>
                      </div>

                      <ul className="space-y-1.5 text-xs leading-relaxed text-[#0F1F1C]/85">
                        {(safety.assessment?.plainEnglishSummary || []).slice(0, 3).map((line, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <CheckCircle2 className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${verdictMeta.text}`} />
                            <span>{line}</span>
                          </li>
                        ))}
                      </ul>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[#526863]">
                        <span>Talvo computed verdict from live CoinGecko data (not an official CoinGecko field).</span>
                        {quoteData.siblingLinks?.nchedoAudit && (
                          <div className="flex flex-wrap items-center gap-3">
                            <a
                              href={quoteData.siblingLinks.nchedoAudit}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 font-semibold text-[#0F1F1C] hover:text-[#059669]"
                            >
                              Deep AI audit in Nchedo
                              <ArrowUpRight className="h-3 w-3" />
                            </a>
                            {quoteData.siblingLinks.efuaEmbed && (
                              <a
                                href={quoteData.siblingLinks.efuaEmbed}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 font-semibold text-[#0F1F1C] hover:text-[#0EA5E9]"
                              >
                                Live chart in Efua
                                <ArrowUpRight className="h-3 w-3" />
                              </a>
                            )}
                            {quoteData.siblingLinks.ojaBacktest && (
                              <a
                                href={quoteData.siblingLinks.ojaBacktest}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 font-semibold text-[#0F1F1C] hover:text-[#B45309]"
                              >
                                Backtest in Oja
                                <ArrowUpRight className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Bottom Half: Flat Execution Breakdown & Primary Pay Action */}
                {!loadingQuote && quoteData && (
                  <div className="space-y-4 bg-[#F6F9F8]/60 p-5 sm:p-6">
                    <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
                      <div className="flex items-center justify-between border-b border-[#DCE7E3] pb-2 sm:border-b-0 sm:pb-0">
                        <span className="text-[#526863]">Jupiter vs. CoinGecko fair</span>
                        <span className="font-mono font-bold text-[#0F1F1C] tabular-nums">
                          {quoteData.quote?.isDirectTransfer
                            ? 'Direct USDC (0% spread)'
                            : quoteData.quote?.quotedUsdc != null
                              ? `$${quoteData.quote.quotedUsdc.toFixed(2)} (${quoteData.quote.divergencePct}% spread)`
                              : 'No route available'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#526863]">Settlement route</span>
                        <span className="font-mono font-semibold text-[#0F1F1C]">
                          {quoteData.quote?.routeDexes?.length > 0
                            ? quoteData.quote.routeDexes.slice(0, 3).join(' -> ')
                            : 'Direct SPL'}
                        </span>
                      </div>
                    </div>

                    {payError && (
                      <div className="rounded border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900">
                        {payError}
                      </div>
                    )}

                    {!wallet && quoteData.accepted && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#DCE7E3] bg-[#ECF4F1] px-4 py-2.5 text-xs text-[#0F1F1C]">
                        <span className="inline-flex items-center gap-1.5 font-semibold">
                          <Lock className="h-3.5 w-3.5 text-[#059669]" />
                          Connect your Solana Devnet wallet to sign and settle on-chain.
                        </span>
                        <button
                          type="button"
                          onClick={onConnectWallet}
                          className="inline-flex items-center gap-1.5 rounded bg-[#059669] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#047857] cursor-pointer"
                        >
                          <Wallet className="h-3.5 w-3.5" />
                          Connect Wallet
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={!quoteData.accepted || paying || !wallet}
                      onClick={handlePayWithWallet}
                      className={`flex w-full items-center justify-center gap-2 rounded px-5 py-3.5 text-sm font-bold transition ${
                        quoteData.accepted && wallet
                          ? 'bg-[#059669] text-white hover:bg-[#047857] active:scale-[0.99] cursor-pointer'
                          : 'cursor-not-allowed bg-[#E2ECE9] text-[#526863]'
                      }`}
                    >
                      {paying ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Awaiting Solana wallet signature...
                        </>
                      ) : !quoteData.accepted ? (
                        'Token blocked by merchant safety shield. Pick another token'
                      ) : !wallet ? (
                        <>
                          <Lock className="h-4 w-4" />
                          Connect Wallet Above to Pay on Devnet
                        </>
                      ) : (
                        <>
                          <Wallet className="h-4 w-4" />
                          Pay {quoteData.payAmount.amount.toLocaleString(undefined, { maximumFractionDigits: 4 })}{' '}
                          {quoteData.payAmount.symbol} (Solana Devnet)
                          <ArrowRight className="h-4 w-4" />
                        </>
                      )}
                    </button>

                    <p className="text-center text-[11px] text-[#526863]">
                      Devnet mode caps on-chain test transfers at 0.02 SOL while recording the exact CoinGecko FX and
                      USDC quote inside the permanent Solana Memo.
                    </p>
                  </div>
                )}
              </>
            )}
          </div>

          {/* RIGHT 5/12: Seamless Solana Pay QR & Shareable Blinks Column */}
          <div className="flex flex-col justify-between p-5 sm:p-6 lg:col-span-5">
            {invoiceBundle ? (
              <>
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <QrCode className="h-4 w-4 text-[#059669]" />
                      <h2 className="text-sm font-extrabold text-[#0F1F1C]">Solana Pay QR &amp; Shareable Blinks</h2>
                    </div>
                    <span className="font-mono text-[10px] font-bold uppercase text-[#526863]">Actions v2</span>
                  </div>

                  <p className="text-xs leading-relaxed text-[#526863]">
                    Scan directly from Phantom or Solflare Mobile, or post the live Blink link on X and messaging apps.
                    Every scan quotes fresh CoinGecko FX rates automatically.
                  </p>

                  <div className="flex flex-col items-center rounded border border-[#DCE7E3] bg-[#F6F9F8] py-5 px-4">
                    <img
                      src={invoiceBundle.qrDataUrl}
                      alt="Solana Pay QR"
                      className="h-44 w-44 rounded border border-[#DCE7E3] bg-white p-2"
                    />
                    <span className="mt-2.5 font-mono text-[11px] font-semibold text-[#526863]">
                      Scan with Phantom Mobile · {inv?.merchantName}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {invoiceBundle.blinkActionUrl && (
                      <button
                        type="button"
                        onClick={() => setBlinkPreviewOpen(true)}
                        className="inline-flex items-center justify-center gap-1.5 rounded bg-[#059669] px-3.5 py-2.5 text-xs font-bold text-white transition hover:bg-[#047857] cursor-pointer"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        Preview Live Blink
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleCopyBlink}
                      className="inline-flex items-center justify-center gap-1.5 rounded bg-[#ECF4F1] px-3.5 py-2.5 text-xs font-bold text-[#059669] transition hover:bg-[#DCECE6] cursor-pointer"
                    >
                      {copiedBlink ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Copied Blink URL
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy Blink URL
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#DCE7E3] pt-3.5 font-mono text-[11px] text-[#526863]">
                  <span>Inspect live JSON endpoints:</span>
                  <div className="flex items-center gap-3">
                    <a
                      href={invoiceBundle.blinkActionUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#0F1F1C] hover:text-[#059669]"
                    >
                      Action JSON
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <span className="text-[#DCE7E3]">·</span>
                    <a
                      href="/actions.json"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#0F1F1C] hover:text-[#059669]"
                    >
                      /actions.json
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center py-12 text-xs text-[#526863]">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#059669]" />
                Generating Solana Pay QR &amp; Blink...
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Full-Width CoinGecko Attribution & Clickable Live Provenance */}
      <CoinGeckoAttribution provenance={quoteData?.provenance || invoiceBundle?.fx?.provenance} />

      <BlinkPreviewModal
        open={blinkPreviewOpen}
        onClose={() => setBlinkPreviewOpen(false)}
        blinkActionUrl={invoiceBundle?.blinkActionUrl}
        wallet={wallet}
        onConnectWallet={onConnectWallet}
      />
    </div>
  );
}
