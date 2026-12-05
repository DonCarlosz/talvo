import React, { useEffect, useState } from 'react';
import { Flame, Loader2, Search, TrendingDown, TrendingUp } from 'lucide-react';
import { talvoApi } from '../lib/api.js';
import { SafetyShieldCard } from './SafetyShieldCard.jsx';
import { CoinGeckoAttribution } from './CoinGeckoAttribution.jsx';

function Sparkline({ points }) {
  if (!points || points.length < 2) return null;
  const vals = points.map((p) => p.close);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const w = 360;
  const h = 76;
  const up = vals[vals.length - 1] >= vals[0];
  const color = up ? '#10B981' : '#EF4444';

  const coords = vals.map((v, idx) => {
    const x = (idx / (vals.length - 1)) * w;
    const y = h - 8 - ((v - min) / span) * (h - 16);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const linePath = `M ${coords.join(' L ')}`;
  const areaPath = `${linePath} L ${w},${h} L 0,${h} Z`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-20 w-full overflow-visible" preserveAspectRatio="none">
      <defs>
        <linearGradient id="talvoSpark" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.22" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill="url(#talvoSpark)" />
      <path d={linePath} fill="none" stroke={color} strokeWidth="2.2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function TokenCheckView({ initialMint = '' }) {
  const [mintInput, setMintInput] = useState(
    initialMint || 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
  );
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadingRisky, setLoadingRisky] = useState(false);
  const [error, setError] = useState('');

  async function inspect(mint) {
    const clean = String(mint || '').trim();
    if (clean.length < 32) {
      setError('Paste a valid Solana token mint address.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await talvoApi.checkToken(clean);
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    inspect(initialMint || 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263');
  }, [initialMint]);

  async function handleCheckFreshRisky() {
    setLoadingRisky(true);
    setError('');
    try {
      const sample = await talvoApi.getFreshRiskySample();
      setMintInput(sample.mint);
      await inspect(sample.mint);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingRisky(false);
    }
  }

  const presets = [
    { label: 'BONK', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' },
    { label: 'JUP', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN' },
    { label: 'NVIDIA xStock (RWA)', mint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh' },
    { label: 'WIF', mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm' },
  ];

  const trades = result?.security?.recentTrades;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-[0_12px_40px_-20px_rgba(15,23,42,0.14)]">
        <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
          3-Second Pre-Swap Token Check
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Paste any Solana token before you buy or accept it. Plain-English safety verdict powered by live CoinGecko
          liquidity, LP-stripped whale share, RWA verification, and recent trade pressure.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            inspect(mintInput);
          }}
          className="mt-4 flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={mintInput}
              onChange={(e) => setMintInput(e.target.value)}
              placeholder="Paste any Solana token mint address..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-3 font-mono text-xs text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="rounded-xl bg-slate-900 px-5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {loading ? 'Checking...' : 'Check'}
          </button>
        </form>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {presets.map((p) => (
            <button
              key={p.mint}
              type="button"
              onClick={() => {
                setMintInput(p.mint);
                inspect(p.mint);
              }}
              className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-100"
            >
              {p.label}
            </button>
          ))}
          <button
            type="button"
            onClick={handleCheckFreshRisky}
            disabled={loadingRisky}
            className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
          >
            {loadingRisky ? <Loader2 className="h-3 w-3 animate-spin" /> : <Flame className="h-3 w-3" />}
            Live new thin pool
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
            {error}
          </div>
        )}

        {loading && (
          <div className="mt-5 flex items-center justify-center gap-2 rounded-2xl bg-slate-50 py-10 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
            Running RWA-aware safety &amp; liquidity checks...
          </div>
        )}

        {!loading && result && (
          <div className="mt-5 space-y-4">
            <SafetyShieldCard
              safety={result}
              accepted={result.assessment?.verdict !== 'BLOCKED'}
              siblingLinks={result.siblingLinks}
            />

            {/* 7-day Price Sparkline + Buy/Sell Pressure */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4">
                <div className="flex items-baseline justify-between">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Live Price · 7D</p>
                    <p className="mt-0.5 font-mono text-lg font-extrabold text-slate-900 tabular-nums">
                      ${result.market.priceUsd < 0.01 ? result.market.priceUsd.toFixed(7) : result.market.priceUsd.toFixed(4)}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-xs font-bold ${
                      result.market.priceChange24hPct >= 0
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {result.market.priceChange24hPct >= 0 ? (
                      <TrendingUp className="h-3 w-3" />
                    ) : (
                      <TrendingDown className="h-3 w-3" />
                    )}
                    {result.market.priceChange24hPct > 0 ? '+' : ''}
                    {result.market.priceChange24hPct}%
                  </span>
                </div>
                <div className="mt-3">
                  <Sparkline points={result.sparkline} />
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Recent DEX Activity ({trades?.sampled || 0} trades)
                  </p>
                  <div className="mt-3 flex items-center justify-between font-mono text-xs font-bold">
                    <span className="text-emerald-700">Buys: {trades?.buys || 0}</span>
                    <span className="text-rose-700">Sells: {trades?.sells || 0}</span>
                  </div>
                  <div className="mt-1.5 flex h-2.5 overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="bg-emerald-500"
                      style={{
                        width: `${trades?.sampled ? Math.round((trades.buys / trades.sampled) * 100) : 50}%`,
                      }}
                    />
                    <div
                      className="bg-rose-500"
                      style={{
                        width: `${trades?.sampled ? Math.round((trades.sells / trades.sampled) * 100) : 50}%`,
                      }}
                    />
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-white p-2.5">
                    <p className="text-[10px] uppercase text-slate-400">Holders</p>
                    <p className="font-mono font-bold text-slate-900 tabular-nums">
                      {(result.security.holderCount || 0).toLocaleString()}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white p-2.5">
                    <p className="text-[10px] uppercase text-slate-400">Pool Age</p>
                    <p className="font-mono font-bold text-slate-900 tabular-nums">
                      {result.market.poolAgeHours != null
                        ? result.market.poolAgeHours >= 48
                          ? `${Math.round(result.market.poolAgeHours / 24)}d`
                          : `${result.market.poolAgeHours}h`
                        : 'N/A'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      <CoinGeckoAttribution provenance={result?.provenance} />
    </div>
  );
}
