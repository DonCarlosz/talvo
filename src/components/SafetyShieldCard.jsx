import React from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';

function fmtUsd(val) {
  const n = Number(val || 0);
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${Math.round(n).toLocaleString()}`;
}

export function SafetyShieldCard({ safety, accepted = true, blockReason = null, siblingLinks = null }) {
  if (!safety) return null;

  const verdict = safety.assessment?.verdict || 'CAUTION';
  const isSafe = verdict === 'SAFE' && accepted;
  const isBlocked = verdict === 'BLOCKED' || !accepted;

  const palette = isBlocked
    ? {
        border: 'border-rose-200',
        bg: 'bg-rose-50/70',
        pillBg: 'bg-rose-600 text-white',
        title: 'Blocked to protect checkout',
        Icon: ShieldAlert,
        iconColor: 'text-rose-600',
      }
    : isSafe
      ? {
          border: 'border-emerald-200',
          bg: 'bg-emerald-50/60',
          pillBg: 'bg-emerald-600 text-white',
          title: 'Safe to pay with',
          Icon: ShieldCheck,
          iconColor: 'text-emerald-600',
        }
      : {
          border: 'border-amber-200',
          bg: 'bg-amber-50/70',
          pillBg: 'bg-amber-500 text-slate-950',
          title: 'Use caution',
          Icon: AlertTriangle,
          iconColor: 'text-amber-600',
        };

  const StatusIcon = palette.Icon;

  return (
    <div className={`rounded-2xl border ${palette.border} ${palette.bg} p-4 transition-all`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {safety.token?.imageUrl ? (
            <img
              src={safety.token.imageUrl}
              alt={safety.token.symbol}
              className="h-9 w-9 rounded-full border border-white bg-white object-cover shadow-xs"
            />
          ) : (
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
              {(safety.token?.symbol || 'T').slice(0, 3)}
            </div>
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-slate-900">
                {safety.token?.name} ({safety.token?.symbol})
              </span>
              {safety.token?.isRwa && (
                <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-800">
                  <Building2 className="h-3 w-3" />
                  Verified RWA · {safety.token.rwaIssuer?.name}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600">{palette.title}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${palette.pillBg}`}>
            <StatusIcon className="h-3.5 w-3.5" />
            {verdict} · {safety.assessment?.score}/100
          </span>
        </div>
      </div>

      {blockReason && isBlocked && (
        <div className="mt-3 rounded-xl border border-rose-200 bg-white/80 px-3 py-2 text-xs font-semibold text-rose-800">
          {blockReason}
        </div>
      )}

      {/* Plain-English 3-bullet summary (Zero crypto jargon!) */}
      <ul className="mt-3 space-y-1.5 text-xs leading-relaxed text-slate-700">
        {(safety.assessment?.plainEnglishSummary || []).slice(0, 3).map((line, i) => (
          <li key={i} className="flex items-start gap-2">
            <CheckCircle2 className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${palette.iconColor}`} />
            <span>{line}</span>
          </li>
        ))}
      </ul>

      {/* Compact verifiable telemetry strip */}
      <div className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-xl bg-white/85 px-2.5 py-2">
          <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">Liquidity</p>
          <p className="mt-0.5 font-mono text-xs font-semibold text-slate-900 tabular-nums">
            {fmtUsd(safety.market?.totalReserveUsd)}
          </p>
        </div>
        <div className="rounded-xl bg-white/85 px-2.5 py-2">
          <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">Top 10 Non-LP</p>
          <p className="mt-0.5 font-mono text-xs font-semibold text-slate-900 tabular-nums">
            {safety.security?.top10ExclLpPct ?? '—'}%
          </p>
        </div>
        <div className="rounded-xl bg-white/85 px-2.5 py-2">
          <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">GT Score</p>
          <p className="mt-0.5 font-mono text-xs font-semibold text-slate-900 tabular-nums">
            {safety.security?.gtScore != null ? `${safety.security.gtScore}/100` : 'N/A'}
          </p>
        </div>
        <div className="rounded-xl bg-white/85 px-2.5 py-2">
          <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">Mint / Freeze</p>
          <p className="mt-0.5 font-mono text-xs font-semibold text-slate-900">
            {safety.security?.issuerAuthorityByDesign
              ? 'Issuer-managed'
              : safety.security?.mintAuthorityEnabled || safety.security?.freezeAuthorityEnabled
                ? 'Active risk'
                : 'Revoked'}
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-black/5 pt-2.5 text-[11px] text-slate-500">
        <span>Talvo computed verdict from live CoinGecko data (not an official CoinGecko field).</span>
        {siblingLinks?.nchedoAudit && (
          <div className="flex items-center gap-3">
            <a
              href={siblingLinks.nchedoAudit}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-0.5 font-semibold text-slate-700 hover:text-emerald-700"
            >
              Deep AI audit in Nchedo
              <ArrowUpRight className="h-3 w-3" />
            </a>
            {siblingLinks.efuaEmbed && (
              <a
                href={siblingLinks.efuaEmbed}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 font-semibold text-slate-700 hover:text-emerald-700"
              >
                Live chart in Efua
                <ArrowUpRight className="h-3 w-3" />
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
