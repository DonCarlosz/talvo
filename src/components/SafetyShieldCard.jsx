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
        bg: 'bg-rose-50/80',
        pillBg: 'bg-[#E11D48] text-white',
        title: 'Blocked to protect checkout',
        Icon: ShieldAlert,
        iconColor: 'text-[#E11D48]',
      }
    : isSafe
      ? {
          border: 'border-[#059669]/30',
          bg: 'bg-[#ECF4F1]/80',
          pillBg: 'bg-[#059669] text-white',
          title: 'Safe to pay with',
          Icon: ShieldCheck,
          iconColor: 'text-[#059669]',
        }
      : {
          border: 'border-amber-200',
          bg: 'bg-amber-50/80',
          pillBg: 'bg-[#D97706] text-white',
          title: 'Use caution',
          Icon: AlertTriangle,
          iconColor: 'text-[#D97706]',
        };

  const StatusIcon = palette.Icon;

  return (
    <div className={`rounded-2xl border ${palette.border} ${palette.bg} p-5 transition-all`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          {safety.token?.imageUrl ? (
            <img
              src={safety.token.imageUrl}
              alt={safety.token.symbol}
              className="h-10 w-10 rounded-full border border-[#DCE7E3] bg-white object-cover"
            />
          ) : (
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#0F1F1C] text-xs font-bold text-white">
              {(safety.token?.symbol || 'T').slice(0, 3)}
            </div>
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base font-bold text-[#0F1F1C]">
                {safety.token?.name} ({safety.token?.symbol})
              </span>
              {safety.token?.isRwa && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#0EA5E9]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#0369A1]">
                  <Building2 className="h-3 w-3" />
                  Verified RWA · {safety.token.rwaIssuer?.name}
                </span>
              )}
            </div>
            <p className="text-xs text-[#526863]">{palette.title}</p>
          </div>
        </div>

        <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${palette.pillBg}`}>
          <StatusIcon className="h-3.5 w-3.5" />
          {verdict} · {safety.assessment?.score}/100
        </span>
      </div>

      {blockReason && isBlocked && (
        <div className="mt-3 rounded-xl border border-rose-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-[#BE123C]">
          {blockReason}
        </div>
      )}

      <ul className="mt-3.5 space-y-1.5 text-xs leading-relaxed text-[#0F1F1C]/85">
        {(safety.assessment?.plainEnglishSummary || []).slice(0, 3).map((line, i) => (
          <li key={i} className="flex items-start gap-2">
            <CheckCircle2 className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${palette.iconColor}`} />
            <span>{line}</span>
          </li>
        ))}
      </ul>

      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-[#DCE7E3]/80 bg-white px-3 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[#526863]">Liquidity</p>
          <p className="mt-0.5 font-mono text-xs font-bold text-[#0F1F1C] tabular-nums">
            {fmtUsd(safety.market?.totalReserveUsd)}
          </p>
        </div>
        <div className="rounded-xl border border-[#DCE7E3]/80 bg-white px-3 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[#526863]">Top 10 Non-LP</p>
          <p className="mt-0.5 font-mono text-xs font-bold text-[#0F1F1C] tabular-nums">
            {safety.security?.top10ExclLpPct ?? 'N/A'}%
          </p>
        </div>
        <div className="rounded-xl border border-[#DCE7E3]/80 bg-white px-3 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[#526863]">GT Score</p>
          <p className="mt-0.5 font-mono text-xs font-bold text-[#0F1F1C] tabular-nums">
            {safety.security?.gtScore != null ? `${safety.security.gtScore}/100` : 'N/A'}
          </p>
        </div>
        <div className="rounded-xl border border-[#DCE7E3]/80 bg-white px-3 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[#526863]">Mint / Freeze</p>
          <p className="mt-0.5 font-mono text-xs font-bold text-[#0F1F1C]">
            {safety.security?.issuerAuthorityByDesign
              ? 'Issuer-managed'
              : safety.security?.mintAuthorityEnabled || safety.security?.freezeAuthorityEnabled
                ? 'Active risk'
                : 'Revoked'}
          </p>
        </div>
      </div>

      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-black/5 pt-2.5 text-[11px] text-[#526863]">
        <span>Talvo computed verdict from live CoinGecko data (not an official CoinGecko field).</span>
        {siblingLinks?.nchedoAudit && (
          <div className="flex flex-wrap items-center gap-3">
            <a
              href={siblingLinks.nchedoAudit}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-0.5 font-semibold text-[#0F1F1C] hover:text-[#059669]"
            >
              Deep AI audit in Nchedo
              <ArrowUpRight className="h-3 w-3" />
            </a>
            {siblingLinks.efuaEmbed && (
              <a
                href={siblingLinks.efuaEmbed}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 font-semibold text-[#0F1F1C] hover:text-[#0EA5E9]"
              >
                Live chart in Efua
                <ArrowUpRight className="h-3 w-3" />
              </a>
            )}
            {siblingLinks.ojaBacktest && (
              <a
                href={siblingLinks.ojaBacktest}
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
  );
}
