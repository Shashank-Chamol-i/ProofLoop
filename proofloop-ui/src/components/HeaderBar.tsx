import { Activity, History, RefreshCw, ShieldCheck, Terminal, Volume2, VolumeX } from 'lucide-react';

interface HeaderBarProps {
  health: 'checking' | 'ok' | 'down';
  healthLatency: number | null;
  onRefreshHealth: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  recentCount: number;
  onOpenHistory: () => void;
  traceCount: number;
  onOpenTrace: () => void;
  hasActiveRun: boolean;
  onGoHome: () => void;
}

export default function HeaderBar({
  health,
  healthLatency,
  onRefreshHealth,
  soundEnabled,
  onToggleSound,
  recentCount,
  onOpenHistory,
  traceCount,
  onOpenTrace,
  hasActiveRun,
  onGoHome,
}: HeaderBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#06080d]/75 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <button
          type="button"
          onClick={onGoHome}
          className="group flex items-center gap-3 text-left transition hover:opacity-95"
        >
          <div className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-400/35 bg-cyan-500/10 text-cyan-300 shadow-[0_0_24px_rgba(34,211,238,0.22)]">
            <ShieldCheck className="h-5 w-5 transition-transform duration-300 group-hover:scale-110" />
            {hasActiveRun && (
              <span className="anim-pulse-ring absolute inset-0 rounded-xl border border-cyan-400/60" />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[15px] font-bold tracking-tight text-white">ProofLoop</span>
              <span className="hidden rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400 sm:inline">
                v1 · MCP
              </span>
            </div>
            <p className="hidden text-[11px] text-zinc-400 sm:block">
              Autonomous Multi-API Verification Lab
            </p>
          </div>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefreshHealth}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 font-mono text-[11px] text-zinc-300 transition hover:border-cyan-400/40 hover:text-white"
            title="Re-check Produck MCP health"
          >
            <span className="relative flex h-2 w-2">
              {health === 'ok' && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-70" />
              )}
              <span
                className={`relative inline-flex h-2 w-2 rounded-full ${
                  health === 'ok'
                    ? 'bg-emerald-400'
                    : health === 'checking'
                      ? 'bg-amber-400'
                      : 'bg-rose-500'
                }`}
              />
            </span>
            <span className="hidden sm:inline">
              {health === 'ok'
                ? `LIVE${healthLatency ? ` · ${healthLatency}ms` : ''}`
                : health === 'checking'
                  ? 'PINGING'
                  : 'OFFLINE'}
            </span>
            <RefreshCw className={`h-3 w-3 opacity-60 ${health === 'checking' ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={onToggleSound}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition ${
              soundEnabled
                ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-300'
                : 'border-white/10 bg-white/[0.04] text-zinc-400 hover:text-white'
            }`}
            title={soundEnabled ? 'Mute sound cues' : 'Enable subtle audio cues'}
          >
            {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
          </button>

          {hasActiveRun && (
            <button
              type="button"
              onClick={onOpenTrace}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-cyan-400/40 hover:bg-cyan-500/10"
            >
              <Terminal className="h-3.5 w-3.5 text-cyan-400" />
              <span className="hidden sm:inline">Trace</span>
              <span className="rounded bg-white/10 px-1.5 font-mono text-[10px]">{traceCount}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenHistory}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-white/25 hover:bg-white/[0.08]"
          >
            <History className="h-3.5 w-3.5 text-zinc-400" />
            <span className="hidden sm:inline">History</span>
            <span className="inline-flex items-center gap-0.5 rounded bg-white/10 px-1.5 font-mono text-[10px]">
              <Activity className="h-2.5 w-2.5 text-emerald-400" />
              {recentCount}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}