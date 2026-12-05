import React, { useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, ShieldCheck } from 'lucide-react';

export function CoinGeckoAttribution({ provenance, compact = false }) {
  const [open, setOpen] = useState(false);
  const citations = provenance?.citations || [];

  return (
    <div className={compact ? 'text-xs text-slate-500' : 'rounded-2xl border border-slate-200/80 bg-white px-4 py-3 text-xs text-slate-500'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
            <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
            <a
              href="https://www.coingecko.com/en/api"
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-emerald-400/70 underline-offset-2 hover:text-slate-900"
            >
              Data by CoinGecko API
            </a>
          </span>
          <span className="text-slate-300">·</span>
          <a
            href="https://www.geckoterminal.com"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-slate-800"
          >
            On-chain pools via GeckoTerminal
          </a>
        </div>

        {citations.length > 0 && (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-100"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            {citations.length} live API calls
            {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>
        )}
      </div>

      {provenance?.disclaimer && !compact && (
        <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">{provenance.disclaimer}</p>
      )}

      {open && citations.length > 0 && (
        <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-2.5">
          {citations.map((c) => (
            <div
              key={`${c.callId}-${c.fetchedAt}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 font-mono text-[11px]"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  {c.callId}
                </span>
                <span className="truncate text-slate-700">{c.endpoint}</span>
              </div>
              <div className="flex items-center gap-2 text-slate-400">
                <span>{c.cacheHit ? 'cached' : `${c.latencyMs}ms`}</span>
                <a
                  href={c.docsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 text-emerald-700 hover:underline"
                >
                  docs
                  <ExternalLink className="h-2.5 w-2.5" />
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
