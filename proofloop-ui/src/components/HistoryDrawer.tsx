import { useState } from 'react';
import { Clock, History, Play, Search, X } from 'lucide-react';
import type { RunSummary, Verdict } from '../types';
import { formatDuration, formatTimeAgo } from '../utils/formatter';

function dotColor(verdict: Verdict | null): string {
  switch (verdict) {
    case 'VERIFIED':
      return 'bg-emerald-400';
    case 'REFUTED':
      return 'bg-rose-400';
    case 'PARTIAL':
      return 'bg-amber-400';
    default:
      return 'bg-zinc-500';
  }
}

interface HistoryDrawerProps {
  open: boolean;
  onClose: () => void;
  runs: RunSummary[];
  activeRunId: string | null;
  onSelectRun: (runId: string) => void;
  onReplayRun: (runId: string) => void;
}

export default function HistoryDrawer({
  open,
  onClose,
  runs,
  activeRunId,
  onSelectRun,
  onReplayRun,
}: HistoryDrawerProps) {
  const [search, setSearch] = useState('');

  if (!open) return null;

  const filtered = runs.filter((r) =>
    r.originalClaim.toLowerCase().includes(search.trim().toLowerCase())
  );

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-black/65 backdrop-blur-sm" onClick={onClose} />

      <aside className="anim-enter relative z-10 flex h-full w-full max-w-md flex-col border-l border-white/10 bg-[#080b12] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-bold text-white">Investigation History ({runs.length})</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-white/[0.08] px-5 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search past claims…"
              className="w-full rounded-lg border border-white/10 bg-black/50 py-1.5 pl-9 pr-3 text-xs text-white placeholder-zinc-500 outline-none focus:border-cyan-400/50"
            />
          </div>
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto px-5 py-4">
          {filtered.length === 0 ? (
            <p className="py-12 text-center text-xs text-zinc-500">No saved runs yet.</p>
          ) : (
            filtered.map((run) => {
              const duration = formatDuration(run.createdAt, run.completedAt);
              const isActive = run.id === activeRunId;
              return (
                <div
                  key={run.id}
                  className={`rounded-2xl border p-3.5 transition ${
                    isActive
                      ? 'border-cyan-400/50 bg-cyan-500/[0.07]'
                      : 'border-white/[0.08] bg-black/40 hover:border-white/20'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectRun(run.id)}
                    className="w-full text-left"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold text-zinc-200">
                        <span className={`h-2 w-2 rounded-full ${dotColor(run.overallVerdict)}`} />
                        {run.overallVerdict ?? run.runStatus}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] text-zinc-500">
                        <Clock className="h-2.5 w-2.5" />
                        {formatTimeAgo(run.createdAt)}
                      </span>
                    </div>
                    <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-zinc-200">
                      {run.originalClaim}
                    </p>
                  </button>

                  <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-2.5">
                    <span className="font-mono text-[10px] text-zinc-500">
                      {run.subClaimCount} claims · {run.apisCalledCount} API(s)
                      {duration ? ` · ${duration}` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => onReplayRun(run.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-fuchsia-400/30 bg-fuchsia-500/10 px-2 py-1 font-mono text-[10px] font-medium text-fuchsia-200 hover:bg-fuchsia-500/20"
                    >
                      <Play className="h-2.5 w-2.5" />
                      Replay
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}