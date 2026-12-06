import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  Lock,
  PlusCircle,
  Shield,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { talvoApi } from '../lib/api.js';
import { useLivePolling } from '../lib/useLivePolling.js';
import { LivePulseBar } from './LivePulseBar.jsx';
import { CoinGeckoAttribution } from './CoinGeckoAttribution.jsx';

export function CreateInvoiceView({
  config,
  wallet,
  initialCreatedId = '',
  initialCreatedToken = '',
  onConnectWallet,
  onCreatedIdChange,
  onInvoiceSaved,
  onCreated,
}) {
  const [merchantName, setMerchantName] = useState('Adaora Studio');
  const [merchantCity, setMerchantCity] = useState('Lagos, Nigeria');
  const [itemTitle, setItemTitle] = useState('Product Landing Page Design');
  const [fiatCode, setFiatCode] = useState('NGN');
  const [fiatAmount, setFiatAmount] = useState('120000');
  const [merchantWallet, setMerchantWallet] = useState(wallet?.publicKey || '');
  const [strictSafety, setStrictSafety] = useState(true);
  const [openAmount, setOpenAmount] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [liveFx, setLiveFx] = useState(null);
  const fxReqRef = useRef(0);

  // Sync receiving wallet automatically on wallet connect / disconnect
  useEffect(() => {
    if (wallet?.publicKey) {
      setMerchantWallet((prev) => prev || wallet.publicKey);
    } else {
      setMerchantWallet('');
    }
  }, [wallet?.publicKey]);

  // Restore recently created invoice if user refreshes on /create?created=<id>&d=<token>
  useEffect(() => {
    if (!initialCreatedId || created?.invoice?.id === initialCreatedId) return;
    let cancelled = false;
    talvoApi
      .getInvoice(initialCreatedId, initialCreatedToken)
      .then((data) => {
        if (!cancelled && data?.invoice) setCreated(data);
      })
      .catch(() => {
        if (!cancelled) onCreatedIdChange?.('', '');
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCreatedId, initialCreatedToken]);

  const fetchLivePreview = async ({ silent = false } = {}) => {
    const reqId = ++fxReqRef.current;
    try {
      if (created?.invoice?.id) {
        const fresh = await talvoApi.getInvoice(created.invoice.id, created.invoice.shareToken || initialCreatedToken);
        if (reqId !== fxReqRef.current) return false;
        setCreated(fresh);
        if (!silent) livePoll.markUpdated();
        return true;
      }
      const amt = Number(fiatAmount);
      if (!Number.isFinite(amt) || amt < 0.01) return false;
      const fx = await talvoApi.getFxPreview({ fiatAmount: amt, fiatCode });
      if (reqId !== fxReqRef.current) return false;
      setLiveFx(fx);
      if (!silent) livePoll.markUpdated();
      return true;
    } catch {
      return false;
    }
  };

  const livePoll = useLivePolling(() => fetchLivePreview({ silent: true }), {
    intervalMs: 15_000,
    enabled: Boolean(created?.invoice?.id || (Number(fiatAmount) >= 0.01 && fiatCode)),
  });

  useEffect(() => {
    if (created?.invoice?.id) return undefined;
    const t = setTimeout(() => {
      fetchLivePreview({ silent: false });
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fiatAmount, fiatCode, created?.invoice?.id]);

  const currencies = config?.currencies || [];
  const selectedCurrency = currencies.find((c) => c.code === fiatCode);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!wallet?.publicKey) {
      setError('Connect your Solana wallet first to publish a merchant payment link.');
      return;
    }
    setCreating(true);
    setError('');
    try {
      const data = await talvoApi.createInvoice({
        merchantName,
        merchantCity,
        itemTitle,
        fiatCode,
        fiatAmount: Number(fiatAmount),
        merchantWallet: (merchantWallet || wallet.publicKey).trim(),
        strictSafety,
        openAmount,
      });
      setCreated(data);
      onInvoiceSaved?.(data.invoice);
      onCreatedIdChange?.(data.invoice.id, data.invoice.shareToken || '');
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  }

  const checkoutShareUrl = created
    ? `${window.location.origin}/pay/${created.invoice.id}${
        created.invoice.shareToken ? `?d=${encodeURIComponent(created.invoice.shareToken)}` : ''
      }`
    : '';

  function copyShareLink() {
    if (!checkoutShareUrl) return;
    navigator.clipboard?.writeText(checkoutShareUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1800);
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left 7/12: Structured Merchant Link Builder */}
        <div className="mint-card overflow-hidden rounded-2xl lg:col-span-7">
          <div className="border-b border-[#E4ECE9] bg-[#F8FBFA] px-5 py-5 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-xl font-extrabold tracking-[-0.02em] text-[#0B1F1A] sm:text-2xl">
                  Price in your currency. Settle in USDC.
                </h1>
                <p className="mt-1 text-xs leading-relaxed text-[#526863] sm:text-sm">
                  Publish a shareable Solana Pay checkout link and Blink in 15 seconds with live CoinGecko FX and
                  pre-pay token safety checks.
                </p>
              </div>
              <LivePulseBar />
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5 p-5 sm:p-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="text-xs font-bold text-[#0B1F1A]">Business or your name</label>
                <input
                  type="text"
                  required
                  value={merchantName}
                  onChange={(e) => setMerchantName(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#DCE7E3] bg-[#F8FBFA] px-3.5 py-2.5 text-sm text-[#0B1F1A] focus:border-[#059669] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-[#0B1F1A]">City / Country</label>
                <input
                  type="text"
                  value={merchantCity}
                  onChange={(e) => setMerchantCity(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#DCE7E3] bg-[#F8FBFA] px-3.5 py-2.5 text-sm text-[#0B1F1A] focus:border-[#059669] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-[#0B1F1A]">What are you charging for?</label>
              <input
                type="text"
                required
                value={itemTitle}
                onChange={(e) => setItemTitle(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#DCE7E3] bg-[#F8FBFA] px-3.5 py-2.5 text-sm text-[#0B1F1A] focus:border-[#059669] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-[#0B1F1A]">Pricing Mode</label>
              <div className="mt-1.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setOpenAmount(false)}
                  className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-left transition cursor-pointer ${
                    !openAmount
                      ? 'border-[#059669] bg-[#EBF5F1] text-[#0B1F1A]'
                      : 'border-[#DCE7E3] bg-[#F8FBFA] text-[#526863] hover:border-[#9CC8B8]'
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                      !openAmount
                        ? 'border-[#059669] bg-[#059669] text-white'
                        : 'border-[#C6D8D1] bg-white text-transparent'
                    }`}
                  >
                    <Check className="h-2.5 w-2.5" strokeWidth={3} />
                  </span>
                  <div>
                    <div className="text-xs font-extrabold">Fixed Price Invoice</div>
                    <div className="mt-0.5 text-[11px] text-[#526863]">Merchant locks exact price</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setOpenAmount(true)}
                  className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-left transition cursor-pointer ${
                    openAmount
                      ? 'border-[#059669] bg-[#EBF5F1] text-[#0B1F1A]'
                      : 'border-[#DCE7E3] bg-[#F8FBFA] text-[#526863] hover:border-[#9CC8B8]'
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                      openAmount
                        ? 'border-[#059669] bg-[#059669] text-white'
                        : 'border-[#C6D8D1] bg-white text-transparent'
                    }`}
                  >
                    <Check className="h-2.5 w-2.5" strokeWidth={3} />
                  </span>
                  <div>
                    <div className="text-xs font-extrabold">Open Amount / Tip Link</div>
                    <div className="mt-0.5 text-[11px] text-[#526863]">Buyer enters any custom amount</div>
                  </div>
                </button>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-[210px_1fr]">
              <div>
                <label className="text-xs font-bold text-[#0B1F1A]">Local currency</label>
                <select
                  value={fiatCode}
                  onChange={(e) => setFiatCode(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#DCE7E3] bg-[#F8FBFA] px-3 py-2.5 text-sm font-semibold text-[#0B1F1A] focus:border-[#059669] focus:bg-white focus:outline-none"
                >
                  {currencies.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} ({c.symbol}) · {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-[#0B1F1A]">
                  {openAmount ? 'Suggested starting amount' : 'Invoice amount'}
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  required
                  value={fiatAmount}
                  onChange={(e) => setFiatAmount(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#DCE7E3] bg-[#F8FBFA] px-3.5 py-2.5 font-mono text-sm font-bold text-[#0B1F1A] tabular-nums focus:border-[#059669] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-[#0B1F1A]">Your Solana receiving wallet (USDC)</label>
                {wallet?.publicKey && (
                  <button
                    type="button"
                    onClick={() => setMerchantWallet(wallet.publicKey)}
                    className="text-xs font-bold text-[#059669] hover:underline cursor-pointer"
                  >
                    Use connected wallet
                  </button>
                )}
              </div>
              <input
                type="text"
                required
                disabled={!wallet?.publicKey}
                value={merchantWallet}
                onChange={(e) => setMerchantWallet(e.target.value)}
                placeholder="Connect your Solana wallet to bind your receiving address..."
                className="mt-1.5 w-full rounded-xl border border-[#DCE7E3] bg-[#F8FBFA] px-3.5 py-2.5 font-mono text-xs text-[#0B1F1A] disabled:cursor-not-allowed disabled:opacity-65 focus:border-[#059669] focus:bg-white focus:outline-none"
              />
            </div>

            {!wallet?.publicKey && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Lock className="h-3.5 w-3.5 text-amber-700" />
                  Connect your Solana wallet to publish and bind your receiving address.
                </span>
                <button
                  type="button"
                  onClick={onConnectWallet}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F1A] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#16342C] cursor-pointer"
                >
                  <Wallet className="h-3.5 w-3.5 text-[#34D399]" />
                  Connect Wallet
                </button>
              </div>
            )}

            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#DCE7E3] bg-[#F8FBFA] p-4">
              <input
                type="checkbox"
                checked={strictSafety}
                onChange={(e) => setStrictSafety(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-[#059669]"
              />
              <div className="text-xs">
                <p className="inline-flex items-center gap-1.5 font-extrabold text-[#0B1F1A]">
                  <Shield className="h-3.5 w-3.5 text-[#059669]" />
                  Strict Merchant Shield (Recommended)
                </p>
                <p className="mt-0.5 leading-relaxed text-[#526863]">
                  Blocks low-liquidity tokens, active mint/freeze traps, and bad swap quotes before checkout while
                  still allowing verified RWA tokenized stocks.
                </p>
              </div>
            </label>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-[#FFF5F7] px-3.5 py-2.5 text-xs font-semibold text-[#BE123C]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={creating || !wallet?.publicKey}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#059669] px-5 py-3.5 text-sm font-extrabold text-white transition hover:bg-[#047857] disabled:cursor-not-allowed disabled:bg-[#E5EEEB] disabled:text-[#607872] cursor-pointer"
            >
              {creating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Creating payment link &amp; Blink...
                </>
              ) : !wallet?.publicKey ? (
                <>
                  <Lock className="h-4 w-4" />
                  Connect Wallet to Generate Checkout Link &amp; Blink
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Generate Checkout Link &amp; Solana Blink
                </>
              )}
            </button>
          </form>
        </div>

        {/* Right 5/12 (Sticky): Live Checkout Card Preview OR Generated QR & Link */}
        <div className="lg:col-span-5 lg:sticky lg:top-20">
          {created ? (
            <div className="mint-card overflow-hidden rounded-2xl">
              <div className="bg-[#0B1F1A] px-5 py-5 text-white">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-[#059669] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-white">
                    {created.invoice.status === 'PAID' ? 'Settled on Devnet' : 'Live & Shareable'}
                  </span>
                  <span className="font-mono text-[11px] text-[#9BC4B7]">{created.invoice.id}</span>
                </div>
                <h2 className="mt-2.5 font-mono text-2xl font-extrabold tracking-tight text-white tabular-nums">
                  {created.fx.fiat.symbol}
                  {created.invoice.fiatAmount.toLocaleString()} {created.invoice.fiatCode}
                </h2>
                <p className="mt-1 font-mono text-xs text-[#34D399] tabular-nums">
                  Settles as ${created.fx.settlement.usdcAmount.toFixed(2)} USDC · 1 USDC = {created.fx.fiat.symbol}
                  {created.fx.fx.fiatPerUsdc.toLocaleString()} {created.invoice.fiatCode}
                </p>
              </div>

              <div className="space-y-4 p-5">
                <div className="flex flex-col items-center rounded-xl border border-[#DCE7E3] bg-[#F8FBFA] p-4">
                  <img src={created.qrDataUrl} alt="Solana Pay QR" className="h-44 w-44 rounded-lg bg-white p-1.5" />
                  <span className="mt-2 font-mono text-[11px] font-semibold text-[#5B726C]">
                    Scannable Solana Pay QR Code
                  </span>
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => onCreated(created.invoice)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#059669] px-4 py-3 text-xs font-extrabold text-white transition hover:bg-[#047857] cursor-pointer"
                  >
                    Open Live Checkout
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={copyShareLink}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#DCE7E3] bg-white px-3.5 py-2.5 text-xs font-bold text-[#0B1F1A] transition hover:border-[#059669] cursor-pointer"
                    >
                      {copiedUrl ? <Check className="h-3.5 w-3.5 text-[#059669]" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedUrl ? 'Link Copied' : 'Copy Pay Link'}
                    </button>
                    <a
                      href={created.dialToBlinkUrl || created.blinkActionUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0B1F1A] px-3 py-2.5 text-xs font-bold text-white transition hover:bg-[#16342C]"
                    >
                      Preview on dial.to
                      <ExternalLink className="h-3 w-3 text-[#34D399]" />
                    </a>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCreated(null);
                      onCreatedIdChange?.('', '');
                    }}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#DCE7E3] bg-[#F8FBFA] px-3.5 py-2 text-xs font-semibold text-[#526863] transition hover:border-[#059669] hover:text-[#0B1F1A] cursor-pointer"
                  >
                    <PlusCircle className="h-3.5 w-3.5" />
                    Create Another Payment Link
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="mint-card overflow-hidden rounded-2xl">
              {/* Live Dark Forest Settlement Preview Strip */}
              <div className="bg-[#0B1F1A] px-5 py-5 text-white">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#9BC4B7]">
                    Live Checkout Preview
                  </span>
                  <span className="rounded-md bg-white/10 px-2 py-0.5 font-mono text-[10px] font-bold text-[#34D399]">
                    {openAmount ? 'OPEN AMOUNT' : 'FIXED PRICE'}
                  </span>
                </div>
                <p className="mt-2.5 font-mono text-[28px] font-extrabold leading-none tracking-[-0.03em] text-white tabular-nums">
                  {liveFx?.fiat?.symbol || selectedCurrency?.symbol || ''}
                  {Number(fiatAmount || 0).toLocaleString()}{' '}
                  <span className="text-sm font-bold text-[#9BC4B7]">{fiatCode}</span>
                </p>
                <p className="mt-1.5 font-mono text-xs text-[#34D399] tabular-nums">
                  {liveFx?.settlement
                    ? `Settles as $${liveFx.settlement.usdcAmount.toFixed(2)} USDC (~${liveFx.settlement.solEquivalent} SOL)`
                    : 'Fetching live CoinGecko FX rate...'}
                </p>
              </div>

              <div className="space-y-4 p-5">
                <div className="flex items-center gap-3 rounded-xl border border-[#DCE7E3] bg-[#F8FBFA] p-3.5">
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#0B1F1A] text-sm font-extrabold text-[#34D399]">
                    {(merchantName || 'T')[0]}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-extrabold text-[#0B1F1A]">
                      {merchantName || 'Your Business'}
                    </p>
                    <p className="truncate text-xs text-[#526863]">
                      {itemTitle || 'Invoice'} · {merchantCity || 'Global'}
                    </p>
                  </div>
                </div>

                <div className="divide-y divide-[#EBF1EF] text-xs">
                  <div className="flex justify-between py-2.5">
                    <span className="text-[#5B726C]">CoinGecko FX Rate</span>
                    <span className="font-mono font-semibold text-[#0B1F1A] tabular-nums">
                      {liveFx?.fx?.fiatPerUsdc
                        ? `1 USDC = ${liveFx.fiat.symbol}${liveFx.fx.fiatPerUsdc.toLocaleString()} ${liveFx.fiat.code}`
                        : 'Syncing...'}
                    </span>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <span className="text-[#5B726C]">Merchant Shield</span>
                    <span className="font-mono font-bold text-[#059669]">
                      {strictSafety ? 'Strict (RWA-aware)' : 'Standard'}
                    </span>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <span className="text-[#5B726C]">Shareable Formats</span>
                    <span className="font-mono font-semibold text-[#0B1F1A]">Pay URL + QR + Blink</span>
                  </div>
                </div>

                <p className="rounded-xl border border-[#E4ECE9] bg-[#F8FBFA] px-3.5 py-2.5 text-[11px] leading-relaxed text-[#526863]">
                  Published links carry compact URL payloads so they remain shareable and scannable even across server
                  restarts.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      <CoinGeckoAttribution provenance={created?.fx?.provenance} />
    </div>
  );
}
