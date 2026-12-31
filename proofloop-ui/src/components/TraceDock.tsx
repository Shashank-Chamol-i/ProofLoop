import { useMemo, useState } from 'react';
import { Activity, ChevronDown, ChevronRight, Copy, Search, Terminal, X } from 'lucide-react';
import type { LiveEventEnvelope, RunEventType } from '../types';

type FilterGroup = 'ALL' | 'DISCOVER' | 'EXECUTE' | 'HEAL' | 'AUTH' | 'VERDICT' | 'ERROR';

function matchesGroup(type: RunEventType, group: FilterGroup): boolean {
  if (group === 'ALL') return true;
  if (group === 'DISCOVER') return type === 'ROUTE_FOUND' || type === 'CLAIMS_SPLIT';
  if (group === 'EXECUTE') return type === 'EXEC_OK';
  if (group === 'HEAL') return type === 'RETRY_DIFF' || type === 'FALLBACK_SWITCH';
  if (group === 'AUTH') return type === 'AUTH_SKIPPED';
  if (group === 'VERDICT') return type === 'SUBCLAIM_VERDICT' || type === 'RUN_COMPLETE';
  return type === 'ERROR';
}

function eventBadgeColor(type: RunEventType): string {
  switch (type) {
    case 'RUN_STARTED':
      return 'border-sky-400/40 bg-sky-500/10 text-sky-300';
    case 'CLAIMS_SPLIT':
      return 'border-indigo-400/40 bg-indigo-500/10 text-indigo-300';
    case 'ROUTE_FOUND':
      return 'border-cyan-400/40 bg-cyan-500/10 text-cyan-300';
    case 'AUTH_SKIPPED':
      return 'border-amber-400/40 bg-amber-500/10 text-amber-300';
    case 'EXEC_OK':
      return 'border-emerald-400/40 bg-emerald-500/10 text-emerald-300';
    case 'RETRY_DIFF':
    case 'FALLBACK_SWITCH':
      return 'border-orange-400/40 bg-orange-500/10 text-orange-300';
    case 'SUBCLAIM_VERDICT':
    case 'RUN_COMPLETE':
      return 'border-teal-400/40 bg-teal-500/10 text-teal-200';
    case 'ERROR':
      return 'border-rose-400/40 bg-rose-500/10 text-rose-300';
  }
}

function summarize(ev: LiveEventEnvelope): string {
  const d = ev.data;
  switch (ev.eventType) {
    case 'RUN_STARTED':
      return 'Pipeline started on Java 21 virtual threads.';
    case 'CLAIMS_SPLIT':
      return `Split input into ${String(d.count ?? 0)} atomic fact(s).`;
    case 'ROUTE_FOUND': {
      const routes = Array.isArray(d.routes) ? (d.routes as Array<Record<string, unknown>>) : [];
      return `${routes.map((r) => `${String(r.providerId ?? '?')} (${String(r.authStatus ?? 'public')})`).join(', ')} · ${String(d.latencyMs ?? '?')}ms`;
    }
    case 'AUTH_SKIPPED':
      return `Skipped ${String(d.providerId ?? 'provider')} — requires login/connection.`;
    case 'EXEC_OK':
      return `${String(d.providerId ?? 'api')} → HTTP ${String(d.httpStatus ?? 200)} · ${String(d.latencyMs ?? '?')}ms · ${String(d.urlsFound ?? 0)} URL(s)`;
    case 'RETRY_DIFF':
      return `${String(d.providerId ?? 'api')} HTTP ${String(d.httpStatus ?? 400)} patched → ${String(d.diff ?? '')}`;
    case 'FALLBACK_SWITCH':
      return `Switched to backup ${String(d.providerId ?? 'api')}: ${String(d.reason ?? '')}`;
    case 'SUBCLAIM_VERDICT':
      return `#${String(d.order ?? '?')} ${String(d.verdict ?? 'UNVERIFIED')} — ${String(d.reason ?? '')}`;
    case 'RUN_COMPLETE':
      return String(d.summaryText ?? 'Run complete.');
    case 'ERROR':
      return `[${String(d.stage ?? 'RUN')}] ${String(d.message ?? 'Error')}`;
  }
}

interface TraceDockProps {
  open: boolean;
  onClose: () => void;
  events: LiveEventEnvelope[];
  isStreaming: boolean;
  subClaimFilter: string | null;
  onClearSubClaimFilter: () => void;
  onCopyTrace: () => void;
}

export default function TraceDock({
  open,
  onClose,
  events,
  isStreaming,
  subClaimFilter,
  onClearSubClaimFilter,
  onCopyTrace,
}: TraceDockProps) {
  const [group, setGroup] = useState<FilterGroup>('ALL');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return events.filter((ev) => {
      if (subClaimFilter && ev.subClaimId !== subClaimFilter) return false;
      if (!matchesGroup(ev.eventType, group)) return false;
      if (!q) return true;
      return `${ev.eventType} ${summarize(ev)} ${JSON.stringify(ev.data)}`.toLowerCase().includes(q);
    });
  }, [events, group, query, subClaimFilter]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-black/65 backdrop-blur-sm" onClick={onClose} />

      <aside className="anim-enter relative z-10 flex h-full w-full max-w-xl flex-col border-l border-white/10 bg-[#080b12] shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Terminal className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-bold tracking-tight text-white">
              Flight Recorder Trace ({events.length})
            </h2>
            {isStreaming && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                <Activity className="h-2.5 w-2.5 animate-pulse" />
                LIVE
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onCopyTrace}
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 font-mono text-[10px] text-zinc-300 hover:text-white"
            >
              <Copy className="h-3 w-3" />
              Copy
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Search & Filter Chips */}
        <div className="space-y-2.5 border-b border-white/[0.08] px-5 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter providers, routes, HTTP status, quirks…"
              className="w-full rounded-lg border border-white/10 bg-black/50 py-1.5 pl-9 pr-3 font-mono text-xs text-white placeholder-zinc-500 outline-none focus:border-cyan-400/50"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', 'DISCOVER', 'EXECUTE', 'HEAL', 'AUTH', 'VERDICT', 'ERROR'] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGroup(g)}
                className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium transition ${
                  group === g
                    ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
                    : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white'
                }`}
              >
                {g}
              </button>
            ))}

            {subClaimFilter && (
              <button
                type="button"
                onClick={onClearSubClaimFilter}
                className="ml-auto rounded-md border border-fuchsia-400/40 bg-fuchsia-500/15 px-2 py-0.5 font-mono text-[10px] text-fuchsia-200"
              >
                Single Claim ×
              </button>
            )}
          </div>
        </div>

        {/* Event Stream */}
        <div className="flex-1 space-y-2 overflow-y-auto px-5 py-4">
          {filtered.length === 0 ? (
            <p className="py-12 text-center font-mono text-xs text-zinc-500">
              No trace events match your filter.
            </p>
          ) : (
            filtered.map((ev) => {
              const openJson = Boolean(expanded[ev.seqNo]);
              return (
                <div
                  key={ev.seqNo}
                  className="rounded-xl border border-white/[0.08] bg-black/45 p-3 transition hover:border-white/20"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpanded((prev) => ({ ...prev, [ev.seqNo]: !openJson }))
                    }
                    className="flex w-full items-start justify-between gap-2 text-left"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {openJson ? (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                      )}
                      <span
                        className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${eventBadgeColor(
                          ev.eventType
                        )}`}
                      >
                        #{ev.seqNo} {ev.eventType}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-zinc-500">
                      {new Date(ev.createdAt).toLocaleTimeString()}
                    </span>
                  </button>

                  <p className="mt-1.5 pl-5 text-xs leading-relaxed text-zinc-300">
                    {summarize(ev)}
                  </p>

                  {openJson && (
                    <pre className="mt-2 ml-5 max-h-56 overflow-auto rounded-lg border border-white/10 bg-[#05070b] p-2.5 font-mono text-[10px] text-cyan-200/90">
                      {JSON.stringify(ev.data, null, 2)}
                    </pre>
                  )}
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}