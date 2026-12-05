import React from 'react';
import { Pause, Play, RefreshCw } from 'lucide-react';

function formatAgo(secondsAgo) {
  if (secondsAgo === null || secondsAgo === undefined) return 'Connecting...';
  if (secondsAgo < 2) return 'Updated just now';
  if (secondsAgo < 60) return `Updated ${secondsAgo}s ago`;
  return `Updated ${Math.floor(secondsAgo / 60)}m ${secondsAgo % 60}s ago`;
}

export function LivePulseBar({
  label = 'Live CoinGecko FX & Shield',
  intervalSec = 20,
  isSyncing = false,
  paused = false,
  secondsAgo = null,
  onTogglePause,
  onRefreshNow,
}) {
  return (
    <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-[#DCE7E3] bg-white px-3 py-1.5 text-[11px] text-[#526863] shadow-2xs">
      <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F1F1C]">
        <span className="relative flex h-2 w-2">
          {!paused && (
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#059669] opacity-60" />
          )}
          <span
            className={`relative inline-flex h-2 w-2 rounded-full ${
              paused ? 'bg-amber-400' : 'bg-[#059669]'
            }`}
          />
        </span>
        <span>{paused ? 'Auto-Sync Paused' : label}</span>
      </span>
      <span className="text-[#CBD5E1]">|</span>
      <span className="font-mono text-[10px] text-[#526863] tabular-nums">
        {isSyncing ? 'Syncing live prices...' : `${formatAgo(secondsAgo)} · ${intervalSec}s`}
      </span>
      <div className="flex items-center gap-1 pl-0.5">
        <button
          type="button"
          onClick={onRefreshNow}
          disabled={isSyncing}
          title="Sync fresh CoinGecko data now"
          className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-[#DCE7E3] bg-[#F6F9F8] text-[#059669] transition hover:border-[#059669] disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`h-2.5 w-2.5 ${isSyncing ? 'animate-spin' : ''}`} />
        </button>
        <button
          type="button"
          onClick={onTogglePause}
          title={paused ? 'Resume live background updates' : 'Pause live background updates'}
          className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-[#DCE7E3] bg-[#F6F9F8] text-[#526863] transition hover:border-[#059669] hover:text-[#0F1F1C] cursor-pointer"
        >
          {paused ? <Play className="h-2.5 w-2.5" /> : <Pause className="h-2.5 w-2.5" />}
        </button>
      </div>
    </div>
  );
}
