import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { AttemptView, SubClaimView, Verdict } from '../types';
import { extractDomain, parseQuirks, prettyJson, shortenUrl } from '../utils/formatter';

type CardTab = 'evidence' | 'trace' | 'sources';

const STEP_LABELS = ['Split', 'Route', 'Execute', 'Verify'] as const;

function stepIndex(status: SubClaimView['status']): number {
  switch (status) {
    case 'PENDING':
      return 0;
    case 'SEARCHING':
      return 1;
    case 'EXECUTING':
      return 2;
    case 'JUDGING':
      return 3;
    case 'DONE':
      return 4;
  }
}

function verdictPillClass(verdict: Verdict | null): string {
  switch (verdict) {
    case 'VERIFIED':
      return 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200';
    case 'REFUTED':
      return 'border-rose-400/45 bg-rose-500/15 text-rose-200';
    case 'PARTIAL':
      return 'border-amber-400/45 bg-amber-500/15 text-amber-200';
    default:
      return 'border-zinc-600/50 bg-zinc-800/60 text-zinc-300';
  }
}

function accentTopBar(verdict: Verdict | null, done: boolean): string {
  if (!done) return 'from-cyan-400 via-indigo-400 to-teal-400';
  switch (verdict) {
    case 'VERIFIED':
      return 'from-emerald-400 to-teal-400';
    case 'REFUTED':
      return 'from-rose-500 to-orange-400';
    case 'PARTIAL':
      return 'from-amber-400 to-yellow-300';
    default:
      return 'from-zinc-500 to-zinc-600';
  }
}

interface SubClaimDeckProps {
  subClaims: SubClaimView[];
  attempts: AttemptView[];
  filterFlagged: boolean;
  onClearFilter: () => void;
  selectedProvider: string | null;
  onCopyText: (text: string, label: string) => void;
  onOpenTraceForSubClaim: (subClaimId: string) => void;
}

export default function SubClaimDeck({
  subClaims,
  attempts,
  filterFlagged,
  onClearFilter,
  selectedProvider,
  onCopyText,
  onOpenTraceForSubClaim,
}: SubClaimDeckProps) {
  const [tabs, setTabs] = useState<Record<string, CardTab>>({});
  const [expandedParams, setExpandedParams] = useState<Record<string, boolean>>({});
  const [showAllRaw, setShowAllRaw] = useState<Record<string, boolean>>({});

  const attemptsByClaim = useMemo(() => {
    const map = new Map<string, AttemptView[]>();
    for (const a of attempts) {
      const list = map.get(a.subClaimId) ?? [];
      list.push(a);
      map.set(a.subClaimId, list);
    }
    return map;
  }, [attempts]);

  const visibleClaims = useMemo(() => {
    return subClaims.filter((sc) => {
      if (filterFlagged && sc.verdict === 'VERIFIED') return false;
      if (selectedProvider) {
        const scAttempts = attemptsByClaim.get(sc.id) ?? [];
        const matched =
          sc.providers?.includes(selectedProvider) ||
          sc.connectProvider === selectedProvider ||
          scAttempts.some((a) => a.providerId === selectedProvider);
        if (!matched) return false;
      }
      return true;
    });
  }, [subClaims, filterFlagged, selectedProvider, attemptsByClaim]);

  if (subClaims.length === 0) {
    return (
      <div className="surface-glass flex items-center gap-3 rounded-2xl p-6 text-sm text-zinc-400">
        <Loader2 className="h-5 w-5 animate-spin text-cyan-400" />
        Decomposing claim into atomic checkable statements…
      </div>
    );
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
          Evidence Cards ({visibleClaims.length}/{subClaims.length})
        </h3>
        {(filterFlagged || selectedProvider) && (
          <button
            type="button"
            onClick={onClearFilter}
            className="rounded-full border border-cyan-400/40 bg-cyan-500/10 px-3 py-1 font-mono text-[10px] text-cyan-200 hover:bg-cyan-500/20"
          >
            Reset Filters
          </button>
        )}
      </div>

      {visibleClaims.length === 0 ? (
        <div className="surface-glass rounded-2xl p-6 text-center text-sm text-zinc-400">
          No statements match the active filter.
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {visibleClaims.map((sc, idx) => {
            const scAttempts = attemptsByClaim.get(sc.id) ?? [];
            const activeTab: CardTab = tabs[sc.id] ?? 'evidence';
            const quirks = scAttempts.flatMap((a) =>
              a.stepType === 'DISCOVER' ? parseQuirks(a.learnedQuirks) : []
            );
            const cited = sc.sources.filter((s) => s.cited);
            const uncited = sc.sources.filter((s) => !s.cited);
            const providers = Array.from(
              new Set(
                sc.providers && sc.providers.length > 0
                  ? sc.providers
                  : scAttempts
                      .filter((a) => a.stepType !== 'DISCOVER' && a.providerId)
                      .map((a) => a.providerId as string)
              )
            );
            const healedCount =
              sc.healedCount ??
              scAttempts.filter((a) => a.stepType === 'RETRY_FIX' && a.outcome === 'SUCCESS').length;
            const currentStep = stepIndex(sc.status);

            return (
              <article
                key={sc.id}
                style={{ animationDelay: `${idx * 70}ms` }}
                onMouseMove={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
                  e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
                }}
                className="anim-enter spotlight-card surface-glass flex flex-col overflow-hidden rounded-2xl transition duration-200 hover:-translate-y-0.5 hover:border-white/20"
              >
                {/* Thin semantic accent top bar */}
                <div
                  className={`h-1 w-full bg-gradient-to-r ${accentTopBar(
                    sc.verdict,
                    sc.status === 'DONE'
                  )}`}
                />

                <div className="flex flex-1 flex-col p-5">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] font-mono text-xs font-semibold text-zinc-300">
                        {sc.claimOrder}
                      </span>
                      <div>
                        <h4 className="text-[15px] font-semibold leading-snug text-white">
                          {sc.claimText}
                        </h4>
                        <p className="mt-1 font-mono text-[11px] text-zinc-500">
                          query → &quot;{sc.searchHint}&quot;
                        </p>
                      </div>
                    </div>

                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-wide ${
                        sc.status === 'DONE'
                          ? verdictPillClass(sc.verdict)
                          : 'border-cyan-400/35 bg-cyan-500/10 text-cyan-200'
                      }`}
                    >
                      {sc.status === 'DONE' ? (
                        sc.verdict === 'VERIFIED' ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : sc.verdict === 'REFUTED' ? (
                          <XCircle className="h-3 w-3" />
                        ) : sc.verdict === 'PARTIAL' ? (
                          <AlertTriangle className="h-3 w-3" />
                        ) : (
                          <ShieldAlert className="h-3 w-3" />
                        )
                      ) : (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      )}
                      {sc.status === 'DONE' ? sc.verdict ?? 'UNVERIFIED' : sc.status}
                    </span>
                  </div>

                  {/* Live 4-step mini progress bar */}
                  {sc.status !== 'DONE' && (
                    <div className="mt-4 grid grid-cols-4 gap-1.5">
                      {STEP_LABELS.map((lbl, i) => (
                        <div key={lbl} className="space-y-1">
                          <div
                            className={`h-1 rounded-full transition-all duration-300 ${
                              i < currentStep
                                ? 'bg-emerald-400'
                                : i === currentStep
                                  ? 'animate-pulse bg-cyan-400'
                                  : 'bg-white/10'
                            }`}
                          />
                          <p className="font-mono text-[9px] uppercase tracking-wider text-zinc-500">
                            {lbl}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Interactive Card Tabs */}
                  <div className="mt-4 flex items-center justify-between gap-2 border-b border-white/[0.08]">
                    <div className="flex gap-1">
                      {(
                        [
                          { id: 'evidence', label: 'Evidence' },
                          {
                            id: 'trace',
                            label: `API & Quirks${quirks.length > 0 ? ` (${quirks.length})` : ''}`,
                          },
                          {
                            id: 'sources',
                            label: `Sources${cited.length > 0 ? ` (${cited.length})` : sc.sources.length > 0 ? ` (${sc.sources.length})` : ''}`,
                          },
                        ] as const
                      ).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setTabs((prev) => ({ ...prev, [sc.id]: t.id }))}
                          className={`relative px-2.5 py-2 font-mono text-[11px] font-medium transition ${
                            activeTab === t.id
                              ? 'text-cyan-300'
                              : 'text-zinc-500 hover:text-zinc-200'
                          }`}
                        >
                          {t.label}
                          {activeTab === t.id && (
                            <span className="absolute inset-x-1 bottom-0 h-0.5 rounded-full bg-cyan-400" />
                          )}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenTraceForSubClaim(sc.id)}
                      className="mb-1 inline-flex items-center gap-1 rounded-md px-2 py-1 font-mono text-[10px] text-zinc-500 transition hover:bg-white/[0.05] hover:text-cyan-300"
                      title="Open event log filtered to this statement"
                    >
                      <Terminal className="h-3 w-3" />
                      Log
                    </button>
                  </div>

                  {/* Tab Panels */}
                  <div className="mt-4 flex-1 space-y-3">
                    {activeTab === 'evidence' && (
                      <>
                        {sc.reason ? (
                          <p className="rounded-xl border border-white/[0.07] bg-black/40 p-3.5 text-[13px] leading-relaxed text-zinc-200">
                            {sc.reason}
                          </p>
                        ) : (
                          <p className="text-xs italic text-zinc-500">
                            Waiting for live API response…
                          </p>
                        )}

                        {/* Semantic Metadata Badges */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          {providers.map((pid) => (
                            <span
                              key={pid}
                              className="inline-flex items-center gap-1 rounded-md border border-cyan-400/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[11px] text-cyan-200"
                            >
                              <Globe className="h-3 w-3" />
                              {pid}
                            </span>
                          ))}

                          {healedCount > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-orange-400/40 bg-orange-500/15 px-2 py-0.5 font-mono text-[11px] text-orange-200">
                              <Wrench className="h-3 w-3" />
                              {healedCount} healed
                            </span>
                          )}

                          {quirks.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setTabs((prev) => ({ ...prev, [sc.id]: 'trace' }))}
                              className="inline-flex items-center gap-1 rounded-md border border-fuchsia-400/35 bg-fuchsia-500/10 px-2 py-0.5 font-mono text-[11px] text-fuchsia-200 hover:bg-fuchsia-500/20"
                            >
                              <Sparkles className="h-3 w-3" />
                              {quirks.length} quirk rule(s)
                            </button>
                          )}

                          {sc.connectProvider && (
                            sc.connectUrl ? (
                              <a
                                href={sc.connectUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-md border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] text-amber-200 hover:bg-amber-500/25"
                              >
                                Connect {sc.connectProvider}
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] text-amber-200">
                                <AlertTriangle className="h-3 w-3" />
                                {sc.connectProvider} skipped (login)
                              </span>
                            )
                          )}

                          {(sc.droppedUrls ?? 0) > 0 && (
                            <span className="rounded-md border border-rose-400/30 bg-rose-500/10 px-2 py-0.5 font-mono text-[10px] text-rose-200">
                              URL Guard dropped {sc.droppedUrls}
                            </span>
                          )}
                        </div>

                        {/* Top cited link preview right on Evidence tab */}
                        {cited.length > 0 && (
                          <div className="space-y-1.5 pt-1">
                            <p className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-emerald-400">
                              <ShieldCheck className="h-3 w-3" />
                              Verified Proof ({cited.length})
                            </p>
                            {cited.slice(0, 2).map((src) => (
                              <div
                                key={src.url}
                                className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/20 bg-emerald-500/[0.04] px-2.5 py-1.5"
                              >
                                <a
                                  href={src.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="flex min-w-0 items-center gap-1.5 text-xs text-cyan-200 hover:text-white hover:underline"
                                >
                                  <Link2 className="h-3 w-3 shrink-0 text-emerald-400" />
                                  <span className="truncate font-mono">{shortenUrl(src.url, 46)}</span>
                                </a>
                                <button
                                  type="button"
                                  onClick={() => onCopyText(src.url, 'Citation URL copied')}
                                  className="shrink-0 rounded p-1 text-zinc-500 hover:bg-white/10 hover:text-white"
                                  title="Copy URL"
                                >
                                  <Copy className="h-3 w-3" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    )}

                    {activeTab === 'trace' && (
                      <div className="space-y-3">
                        {/* Learned Quirks with Confidence Bars */}
                        {quirks.length > 0 && (
                          <div className="space-y-2 rounded-xl border border-fuchsia-400/25 bg-fuchsia-950/20 p-3">
                            <p className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-fuchsia-300">
                              <Sparkles className="h-3 w-3" />
                              Produck Auto-Learned Quirks
                            </p>
                            <div className="space-y-2">
                              {quirks.map((q, qi) => (
                                <div key={qi} className="space-y-1">
                                  <div className="flex items-start justify-between gap-2 text-xs text-fuchsia-100">
                                    <span>{q.rule}</span>
                                    {q.confidence !== undefined && (
                                      <span className="shrink-0 font-mono text-[10px] text-fuchsia-300">
                                        {Math.round(q.confidence * 100)}%
                                      </span>
                                    )}
                                  </div>
                                  {q.confidence !== undefined && (
                                    <div className="h-1 w-full overflow-hidden rounded-full bg-fuchsia-900/60">
                                      <div
                                        className="h-full rounded-full bg-gradient-to-r from-fuchsia-400 to-cyan-400"
                                        style={{ width: `${Math.min(100, Math.round(q.confidence * 100))}%` }}
                                      />
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Execution Attempts Breakdown */}
                        {scAttempts.length === 0 ? (
                          <p className="text-xs text-zinc-500">
                            Attempt trace populates when the run completes.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {scAttempts.map((a) => {
                              const open = Boolean(expandedParams[a.id]);
                              return (
                                <div
                                  key={a.id}
                                  className="rounded-xl border border-white/[0.08] bg-black/45 p-2.5"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-200">
                                        {a.stepType}
                                      </span>
                                      <span className="font-mono text-[11px] text-cyan-200">
                                        {a.routeId ?? a.providerId ?? 'search'}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-2 font-mono text-[10px]">
                                      {a.httpStatus && (
                                        <span
                                          className={
                                            a.httpStatus >= 400
                                              ? 'text-rose-300'
                                              : 'text-emerald-300'
                                          }
                                        >
                                          HTTP {a.httpStatus}
                                        </span>
                                      )}
                                      {a.latencyMs !== null && (
                                        <span className="text-zinc-400">{a.latencyMs}ms</span>
                                      )}
                                    </div>
                                  </div>

                                  {a.fixDiff && (
                                    <p className="mt-1.5 rounded border border-orange-400/30 bg-orange-500/10 px-2 py-1 font-mono text-[10px] text-orange-200">
                                      diff: {a.fixDiff}
                                    </p>
                                  )}

                                  {a.sanitizedParams && (
                                    <div className="mt-1.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedParams((prev) => ({
                                            ...prev,
                                            [a.id]: !open,
                                          }))
                                        }
                                        className="inline-flex items-center gap-1 font-mono text-[10px] text-zinc-400 hover:text-cyan-300"
                                      >
                                        <Code2 className="h-3 w-3" />
                                        {open ? 'Hide params' : 'Inspect sanitized params'}
                                        {open ? (
                                          <ChevronUp className="h-3 w-3" />
                                        ) : (
                                          <ChevronDown className="h-3 w-3" />
                                        )}
                                      </button>
                                      {open && (
                                        <pre className="mt-1.5 max-h-44 overflow-auto rounded-lg border border-white/10 bg-[#05070b] p-2.5 font-mono text-[10px] text-emerald-200/90">
                                          {prettyJson(a.sanitizedParams)}
                                        </pre>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {activeTab === 'sources' && (
                      <div className="space-y-3">
                        {cited.length > 0 && (
                          <div className="space-y-1.5">
                            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                              Cited &amp; Verified ({cited.length})
                            </p>
                            {cited.map((src) => (
                              <a
                                key={src.url}
                                href={src.url}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center justify-between gap-2 rounded-lg border border-emerald-400/25 bg-emerald-500/[0.06] px-3 py-2 text-xs text-cyan-200 transition hover:border-emerald-400/60 hover:text-white"
                              >
                                <span className="truncate font-mono">{extractDomain(src.url)} — {shortenUrl(src.url, 40)}</span>
                                <ExternalLink className="h-3 w-3 shrink-0" />
                              </a>
                            ))}
                          </div>
                        )}

                        {uncited.length > 0 && (
                          <div className="space-y-1.5">
                            <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                              Other Raw URLs Scanned ({uncited.length})
                            </p>
                            <div className="max-h-44 space-y-1 overflow-y-auto pr-1">
                              {(showAllRaw[sc.id] ? uncited : uncited.slice(0, 12)).map((src) => (
                                <a
                                  key={src.url}
                                  href={src.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="flex items-center gap-1.5 truncate rounded px-2 py-1 font-mono text-[11px] text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200"
                                >
                                  <Globe className="h-3 w-3 shrink-0 opacity-50" />
                                  <span className="truncate">{shortenUrl(src.url, 56)}</span>
                                </a>
                              ))}
                            </div>
                            {uncited.length > 12 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setShowAllRaw((prev) => ({
                                    ...prev,
                                    [sc.id]: !prev[sc.id],
                                  }))
                                }
                                className="font-mono text-[10px] text-cyan-300 hover:underline"
                              >
                                {showAllRaw[sc.id]
                                  ? 'Show fewer'
                                  : `Show all ${uncited.length} raw URLs`}
                              </button>
                            )}
                          </div>
                        )}

                        {sc.sources.length === 0 && (
                          <p className="text-xs text-zinc-500">
                            No external URLs were returned inside the API payload for this check.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}