import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  Filter,
  Loader2,
  Play,
  RefreshCw,
  Share2,
  ShieldAlert,
  Sparkles,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { RunSummary, SubClaimView, Verdict } from '../types';
import { formatDuration } from '../utils/formatter';

function useCountUp(target: number): number {
  const [val, setVal] = useState(0);
  useEffect(() => {
    const startVal = 0;
    const t0 = performance.now();
    const duration = 620;
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setVal(Math.round(startVal + (target - startVal) * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return val;
}

const SPARKS = [
  { bx: '-52px', by: '-36px', c: '#34d399' },
  { bx: '56px', by: '-34px', c: '#22d3ee' },
  { bx: '-62px', by: '8px', c: '#6ee7b7' },
  { bx: '64px', by: '12px', c: '#34d399' },
  { bx: '-30px', by: '-54px', c: '#a7f3d0' },
  { bx: '32px', by: '-52px', c: '#67e8f9' },
  { bx: '-36px', by: '42px', c: '#34d399' },
  { bx: '38px', by: '40px', c: '#22d3ee' },
];

function verdictTheme(verdict: Verdict | null) {
  switch (verdict) {
    case 'VERIFIED':
      return {
        border: 'border-emerald-500/35',
        glow: 'shadow-[0_0_60px_-20px_rgba(16,185,129,0.45)]',
        ring: '#10b981',
        badge: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200',
        headline: 'Evidence aligns across checked APIs',
        guidance: 'Safe to cite. Every linked source below passed the URL Guard against live API payloads.',
        ctaLabel: 'Copy Verified Brief',
      };
    case 'REFUTED':
      return {
        border: 'border-rose-500/40',
        glow: 'shadow-[0_0_60px_-20px_rgba(244,63,94,0.45)]',
        ring: '#f43f5e',
        badge: 'border-rose-400/50 bg-rose-500/15 text-rose-200',
        headline: 'Direct contradiction detected',
        guidance: 'Do not repeat unchallenged. Share the rebuttal snippet with the live API findings attached.',
        ctaLabel: 'Copy Rebuttal',
      };
    case 'PARTIAL':
      return {
        border: 'border-amber-500/35',
        glow: 'shadow-[0_0_60px_-20px_rgba(245,158,11,0.38)]',
        ring: '#f59e0b',
        badge: 'border-amber-400/50 bg-amber-500/15 text-amber-200',
        headline: 'Mixed findings — review flagged statements',
        guidance: 'Parts of the claim checked out while others failed or stayed unverified. Inspect each card before sharing.',
        ctaLabel: 'Copy Nuanced Summary',
      };
    case 'UNVERIFIED':
      return {
        border: 'border-white/15',
        glow: '',
        ring: '#94a3b8',
        badge: 'border-zinc-500/40 bg-zinc-700/30 text-zinc-200',
        headline: 'Insufficient live public evidence',
        guidance: 'Add concrete names, stock tickers, repos, or package versions — or connect login-gated providers.',
        ctaLabel: 'Copy Diagnostic',
      };
    default:
      return {
        border: 'border-cyan-400/30',
        glow: 'shadow-[0_0_60px_-20px_rgba(34,211,238,0.38)]',
        ring: '#22d3ee',
        badge: 'border-cyan-400/45 bg-cyan-500/15 text-cyan-200',
        headline: 'Investigating across Produck APIs…',
        guidance: 'Executing parallel sub-claims on virtual threads and validating every URL against raw responses.',
        ctaLabel: 'Copy',
      };
  }
}

interface VerdictHeroProps {
  run: RunSummary;
  subClaims: SubClaimView[];
  rawUrlsCount: number;
  citedUrlsCount: number;
  isStreaming: boolean;
  onCopySummary: () => void;
  onOpenShareCard: () => void;
  onDownloadAudit: () => void;
  onChallengeClaim: () => void;
  onReplayRun: () => void;
  onFilterFlagged: () => void;
  isFiltered: boolean;
}

export default function VerdictHero({
  run,
  subClaims,
  rawUrlsCount,
  citedUrlsCount,
  isStreaming,
  onCopySummary,
  onOpenShareCard,
  onDownloadAudit,
  onChallengeClaim,
  onReplayRun,
  onFilterFlagged,
  isFiltered,
}: VerdictHeroProps) {
  const theme = verdictTheme(run.overallVerdict);
  const elapsed = formatDuration(run.createdAt, run.completedAt);

  const verifiedCount = subClaims.filter((s) => s.verdict === 'VERIFIED').length;
  const totalDone = subClaims.filter((s) => s.status === 'DONE').length;
  const ratioPct =
    run.overallVerdict === 'REFUTED'
      ? 100
      : subClaims.length > 0
        ? Math.round((verifiedCount / subClaims.length) * 100)
        : 0;
  const circumference = 2 * Math.PI * 36;
  const dashOffset = isStreaming
    ? circumference * 0.68
    : circumference - (ratioPct / 100) * circumference;

  const animStatements = useCountUp(run.subClaimCount);
  const animApis = useCountUp(run.apisCalledCount);
  const animHealed = useCountUp(run.retriesHealedCount);
  const animUrls = useCountUp(rawUrlsCount);

  return (
    <section
      key={run.overallVerdict ?? 'running'}
      className={`anim-enter surface-glass relative overflow-hidden rounded-3xl p-5 sm:p-6 ${theme.border} ${
        theme.glow
      } ${run.overallVerdict === 'REFUTED' ? 'anim-shake' : ''}`}
    >
      <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        {/* Left: Animated Gauge + Verdict Stamp + Reaction Advice */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
            {run.overallVerdict === 'VERIFIED' &&
              SPARKS.map((sp, i) => (
                <span
                  key={i}
                  className="anim-burst pointer-events-none absolute h-1.5 w-1.5 rounded-full"
                  style={
                    {
                      background: sp.c,
                      '--bx': sp.bx,
                      '--by': sp.by,
                    } as React.CSSProperties
                  }
                />
              ))}

            <svg className="h-24 w-24 -rotate-90" viewBox="0 0 88 88">
              <circle
                cx="44"
                cy="44"
                r="36"
                fill="none"
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="7"
              />
              <circle
                cx="44"
                cy="44"
                r="36"
                fill="none"
                stroke={theme.ring}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className={`transition-all duration-700 ease-out ${isStreaming ? 'animate-spin origin-center' : ''}`}
              />
            </svg>

            <div className="absolute flex flex-col items-center justify-center text-center">
              {isStreaming ? (
                <Loader2 className="h-6 w-6 animate-spin text-cyan-300" />
              ) : run.overallVerdict === 'VERIFIED' ? (
                <>
                  <CheckCircle2 className="h-6 w-6 text-emerald-400" />
                  <span className="font-mono text-[10px] font-bold text-emerald-300">{ratioPct}%</span>
                </>
              ) : run.overallVerdict === 'REFUTED' ? (
                <XCircle className="h-7 w-7 text-rose-400" />
              ) : run.overallVerdict === 'PARTIAL' ? (
                <>
                  <AlertTriangle className="h-5 w-5 text-amber-400" />
                  <span className="font-mono text-[10px] font-bold text-amber-300">
                    {verifiedCount}/{subClaims.length}
                  </span>
                </>
              ) : (
                <ShieldAlert className="h-6 w-6 text-zinc-400" />
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] font-bold tracking-wider ${
                  run.overallVerdict ? 'anim-stamp' : ''
                } ${theme.badge}`}
              >
                {run.overallVerdict ?? `LIVE ${totalDone}/${run.subClaimCount || '…'}`}
              </span>
              {elapsed && (
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 font-mono text-[11px] text-zinc-300">
                  {elapsed}
                </span>
              )}
              <span className="font-mono text-[11px] text-zinc-500">#{run.id.slice(0, 8)}</span>
            </div>

            <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
              {theme.headline}
            </h2>
            <p className="max-w-xl text-xs leading-relaxed text-zinc-400 sm:text-sm">
              {theme.guidance}
            </p>
          </div>
        </div>

        {/* Right: Odometer Metrics */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:w-[370px] lg:shrink-0">
          <div className="rounded-2xl border border-white/[0.07] bg-black/40 p-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">Claims</p>
            <p className="mt-1 font-mono text-2xl font-bold text-white">{animStatements}</p>
          </div>
          <div className="rounded-2xl border border-white/[0.07] bg-black/40 p-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">Live APIs</p>
            <p className="mt-1 font-mono text-2xl font-bold text-cyan-300">{animApis}</p>
          </div>
          <div className="rounded-2xl border border-white/[0.07] bg-black/40 p-3">
            <p className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
              <Wrench className="h-2.5 w-2.5" /> Healed
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-orange-300">{animHealed}</p>
          </div>
          <div className="rounded-2xl border border-white/[0.07] bg-black/40 p-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">URLs</p>
            <p className="mt-1 font-mono text-2xl font-bold text-emerald-300">
              {citedUrlsCount > 0 ? citedUrlsCount : animUrls}
            </p>
            {citedUrlsCount > 0 && rawUrlsCount > citedUrlsCount && (
              <p className="font-mono text-[9px] text-zinc-500">of {animUrls} scanned</p>
            )}
          </div>
        </div>
      </div>

      {/* Interactive Reaction & Next-Step Deck */}
      {!isStreaming && run.overallVerdict && (
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-white/[0.08] pt-4">
          <button
            type="button"
            onClick={onCopySummary}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-zinc-200"
          >
            <Copy className="h-3.5 w-3.5" />
            {theme.ctaLabel}
          </button>

          <button
            type="button"
            onClick={onOpenShareCard}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2 text-xs font-medium text-zinc-100 transition hover:border-cyan-400/50 hover:bg-cyan-500/10"
          >
            <Share2 className="h-3.5 w-3.5 text-cyan-300" />
            Receipt Card
          </button>

          <button
            type="button"
            onClick={onDownloadAudit}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2 text-xs font-medium text-zinc-100 transition hover:border-white/30 hover:bg-white/[0.1]"
          >
            <Download className="h-3.5 w-3.5 text-zinc-300" />
            Export JSON
          </button>

          <button
            type="button"
            onClick={onReplayRun}
            className="inline-flex items-center gap-1.5 rounded-xl border border-fuchsia-400/30 bg-fuchsia-500/10 px-3.5 py-2 text-xs font-medium text-fuchsia-200 transition hover:bg-fuchsia-500/20"
          >
            <Play className="h-3.5 w-3.5" />
            Replay Live
          </button>

          {run.overallVerdict === 'PARTIAL' && (
            <button
              type="button"
              onClick={onFilterFlagged}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition ${
                isFiltered
                  ? 'border-amber-400/60 bg-amber-500/20 text-amber-100'
                  : 'border-amber-400/30 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20'
              }`}
            >
              <Filter className="h-3.5 w-3.5" />
              {isFiltered ? 'Showing Flagged' : 'Filter Flagged'}
            </button>
          )}

          <button
            type="button"
            onClick={onChallengeClaim}
            className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-3.5 py-2 text-xs font-medium text-cyan-200 transition hover:bg-cyan-500/20"
          >
            {run.overallVerdict === 'VERIFIED' ? (
              <>
                <RefreshCw className="h-3.5 w-3.5" />
                Challenge This Verdict
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                Try Inverted Claim
              </>
            )}
          </button>
        </div>
      )}
    </section>
  );
}