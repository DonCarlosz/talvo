import React, { useState } from 'react';
import { ArrowRight, Check, Copy, ExternalLink, Loader2, Shield, Sparkles } from 'lucide-react';
import { talvoApi } from '../lib/api.js';
import { CoinGeckoAttribution } from './CoinGeckoAttribution.jsx';

export function CreateInvoiceView({ config, wallet, onCreated }) {
  const [merchantName, setMerchantName] = useState('Adaora Studio');
  const [merchantCity, setMerchantCity] = useState('Lagos, Nigeria');
  const [itemTitle, setItemTitle] = useState('Product Landing Page Design');
  const [fiatCode, setFiatCode] = useState('NGN');
  const [fiatAmount, setFiatAmount] = useState('120000');
  const [merchantWallet, setMerchantWallet] = useState(
    wallet?.publicKey || 'vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg'
  );
  const [strictSafety, setStrictSafety] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const currencies = config?.currencies || [];

  async function handleSubmit(e) {
    e.preventDefault();
    setCreating(true);
    setError('');
    try {
      const data = await talvoApi.createInvoice({
        merchantName,
        merchantCity,
        itemTitle,
        fiatCode,
        fiatAmount: Number(fiatAmount),
        merchantWallet,
        strictSafety,
      });
      setCreated(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  }

  const checkoutShareUrl = created ? `${window.location.origin}/?invoice=${created.invoice.id}` : '';

  function copyShareLink() {
    if (!checkoutShareUrl) return;
    navigator.clipboard?.writeText(checkoutShareUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1800);
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-[0_12px_40px_-20px_rgba(15,23,42,0.14)]">
        <div className="mb-5">
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
            Price in your currency. Get paid in USDC.
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Create a shareable Solana Pay checkout link and Blink in 15 seconds. Customers pay with any safe Solana
            token; Talvo verifies live CoinGecko FX and liquidity automatically.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="text-xs font-bold text-slate-700">Business or your name</label>
              <input
                type="text"
                required
                value={merchantName}
                onChange={(e) => setMerchantName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">City / Country</label>
              <input
                type="text"
                value={merchantCity}
                onChange={(e) => setMerchantCity(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-slate-700">What are you charging for?</label>
            <input
              type="text"
              required
              value={itemTitle}
              onChange={(e) => setItemTitle(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-[170px_1fr]">
            <div>
              <label className="text-xs font-bold text-slate-700">Local currency</label>
              <select
                value={fiatCode}
                onChange={(e) => setFiatCode(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
              >
                {currencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol}) — {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Invoice amount</label>
              <input
                type="number"
                step="any"
                min="0.01"
                required
                value={fiatAmount}
                onChange={(e) => setFiatAmount(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 font-mono text-sm font-bold text-slate-900 tabular-nums focus:border-slate-900 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700">Your Solana receiving wallet (USDC)</label>
              {wallet?.publicKey && (
                <button
                  type="button"
                  onClick={() => setMerchantWallet(wallet.publicKey)}
                  className="text-xs font-semibold text-emerald-700 hover:underline"
                >
                  Use connected wallet
                </button>
              )}
            </div>
            <input
              type="text"
              required
              value={merchantWallet}
              onChange={(e) => setMerchantWallet(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 font-mono text-xs text-slate-800 focus:border-slate-900 focus:bg-white focus:outline-none"
            />
          </div>

          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5">
            <input
              type="checkbox"
              checked={strictSafety}
              onChange={(e) => setStrictSafety(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-emerald-600"
            />
            <div className="text-xs">
              <p className="font-bold text-slate-900 inline-flex items-center gap-1">
                <Shield className="h-3.5 w-3.5 text-emerald-600" />
                Strict Merchant Shield (Recommended)
              </p>
              <p className="mt-0.5 text-slate-500">
                Automatically blocks low-liquidity tokens, active mint/freeze scams, and bad swap quotes before checkout
                (still allows verified RWA tokenized stocks).
              </p>
            </div>
          </label>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={creating}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 px-5 py-3.5 text-sm font-bold text-white transition hover:bg-slate-800 disabled:opacity-60"
          >
            {creating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Creating payment link &amp; Blink...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4 text-emerald-400" />
                Generate Checkout Link &amp; Solana Blink
              </>
            )}
          </button>
        </form>
      </div>

      {/* Created Invoice Output Card */}
      {created && (
        <div className="rounded-3xl border border-emerald-200 bg-emerald-50/50 p-6">
          <div className="grid gap-5 sm:grid-cols-[160px_1fr] sm:items-center">
            <div className="flex flex-col items-center rounded-2xl bg-white p-2.5 shadow-xs">
              <img src={created.qrDataUrl} alt="Solana Pay QR" className="h-36 w-36" />
              <span className="mt-1 font-mono text-[10px] text-slate-400">Solana Pay QR</span>
            </div>

            <div className="space-y-3">
              <div>
                <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                  Live &amp; Ready
                </span>
                <h2 className="mt-2 text-lg font-extrabold text-slate-900">
                  {created.fx.fiat.symbol}
                  {created.invoice.fiatAmount.toLocaleString()} {created.invoice.fiatCode} → $
                  {created.fx.settlement.usdcAmount.toFixed(2)} USDC
                </h2>
                <p className="text-xs text-slate-600">
                  Live rate locked from CoinGecko: 1 USDC = {created.fx.fiat.symbol}
                  {created.fx.fx.fiatPerUsdc.toLocaleString()} {created.invoice.fiatCode}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onCreated(created.invoice)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
                >
                  Open Live Checkout
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={copyShareLink}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {copiedUrl ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedUrl ? 'Link Copied' : 'Copy Pay Link'}
                </button>
                <a
                  href={created.blinkActionUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Blink Action
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      <CoinGeckoAttribution provenance={created?.fx?.provenance} />
    </div>
  );
}
