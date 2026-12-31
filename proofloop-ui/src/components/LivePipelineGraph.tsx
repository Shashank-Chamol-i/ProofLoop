import { useMemo } from 'react';
import { CheckCircle2, Lock, Sparkles, Wrench, XCircle } from 'lucide-react';
import type { AttemptView, LiveEventEnvelope, RunSummary, SubClaimView, Verdict } from '../types';

interface ProviderNode {
  id: string;
  state: 'ok' | 'healed' | 'skipped' | 'running' | 'error';
  latencyMs: number | null;
  hasQuirks: boolean;
}

interface LivePipelineGraphProps {
  run: RunSummary;
  subClaims: SubClaimView[];
  attempts: AttemptView[];
  events: LiveEventEnvelope[];
  isStreaming: boolean;
  selectedProvider: string | null;
  onSelectProvider: (providerId: string | null) => void;
}

function verdictStroke(verdict: Verdict | null): string {
  switch (verdict) {
    case 'VERIFIED':
      return '#10b981';
    case 'REFUTED':
      return '#f43f5e';
    case 'PARTIAL':
      return '#f59e0b';
    default:
      return '#64748b';
  }
}

export default function LivePipelineGraph({
  run,
  subClaims,
  attempts,
  events,
  isStreaming,
  selectedProvider,
  onSelectProvider,
}: LivePipelineGraphProps) {
  const providers = useMemo<ProviderNode[]>(() => {
    const map = new Map<string, ProviderNode>();

    for (const ev of events) {
      const d = ev.data;
      if (ev.eventType === 'AUTH_SKIPPED' && typeof d.providerId === 'string') {
        if (!map.has(d.providerId)) {
          map.set(d.providerId, { id: d.providerId, state: 'skipped', latencyMs: null, hasQuirks: false });
        }
      }
      if (ev.eventType === 'ROUTE_FOUND' && Array.isArray(d.routes)) {
        for (const r of d.routes as Array<Record<string, unknown>>) {
          if (typeof r.providerId !== 'string') continue;
          const prev = map.get(r.providerId);
          map.set(r.providerId, {
            id: r.providerId,
            state: prev?.state === 'ok' || prev?.state === 'healed' ? prev.state : 'running',
            latencyMs: prev?.latencyMs ?? null,
            hasQuirks: Boolean(r.hasQuirks) || Boolean(prev?.hasQuirks),
          });
        }
      }
      if (ev.eventType === 'RETRY_DIFF' && typeof d.providerId === 'string') {
        const prev = map.get(d.providerId);
        map.set(d.providerId, {
          id: d.providerId,
          state: 'healed',
          latencyMs: prev?.latencyMs ?? null,
          hasQuirks: true,
        });
      }
      if (ev.eventType === 'EXEC_OK' && typeof d.providerId === 'string') {
        const prev = map.get(d.providerId);
        map.set(d.providerId, {
          id: d.providerId,
          state: prev?.state === 'healed' || d.stepType === 'RETRY_FIX' ? 'healed' : 'ok',
          latencyMs: typeof d.latencyMs === 'number' ? d.latencyMs : prev?.latencyMs ?? null,
          hasQuirks: Boolean(prev?.hasQuirks),
        });
      }
    }

    for (const a of attempts) {
      if (!a.providerId) continue;
      const prev = map.get(a.providerId);
      const hasQuirks = Boolean(a.learnedQuirks && a.learnedQuirks.trim() !== '[]');
      if (a.stepType === 'RETRY_FIX' && a.outcome === 'SUCCESS') {
        map.set(a.providerId, { id: a.providerId, state: 'healed', latencyMs: a.latencyMs, hasQuirks: true });
      } else if (a.stepType !== 'DISCOVER' && a.outcome === 'SUCCESS') {
        map.set(a.providerId, {
          id: a.providerId,
          state: prev?.state === 'healed' ? 'healed' : 'ok',
          latencyMs: a.latencyMs ?? prev?.latencyMs ?? null,
          hasQuirks: hasQuirks || Boolean(prev?.hasQuirks),
        });
      } else if (a.outcome === 'AUTH_REQUIRED' && !prev) {
        map.set(a.providerId, { id: a.providerId, state: 'skipped', latencyMs: null, hasQuirks: false });
      } else if (hasQuirks && prev) {
        map.set(a.providerId, { ...prev, hasQuirks: true });
      }
    }

    return Array.from(map.values()).slice(0, 6);
  }, [events, attempts]);

  const hasSplit = subClaims.length > 0 || events.some((e) => e.eventType === 'CLAIMS_SPLIT');
  const hasDiscover = providers.length > 0 || events.some((e) => e.eventType === 'ROUTE_FOUND');
  const hasExec = providers.some((p) => p.state === 'ok' || p.state === 'healed');
  const hasVerdict = run.overallVerdict !== null;

  const height = Math.max(210, providers.length * 58 + 56);
  const centerY = height / 2;

  const providerYs = providers.map((_, idx) => {
    if (providers.length === 1) return centerY;
    const pad = 42;
    const span = height - pad * 2;
    return pad + (span * idx) / (providers.length - 1);
  });

  const stageNodes = [
    { x: 76, label: 'CLAIM', sub: 'Input', done: true, color: '#22d3ee' },
    { x: 226, label: 'SPLIT', sub: `${subClaims.length || '…'} facts`, done: hasSplit, color: '#818cf8' },
    { x: 382, label: 'PRODUCK', sub: 'MCP Router', done: hasDiscover, color: '#2dd4bf' },
    { x: 738, label: 'URL GUARD', sub: 'Anti-Fake', done: hasExec, color: '#38bdf8' },
    {
      x: 896,
      label: run.overallVerdict ?? 'JUDGE',
      sub: hasVerdict ? 'Stamped' : 'Pending',
      done: hasVerdict,
      color: verdictStroke(run.overallVerdict),
    },
  ];

  return (
    <section className="anim-enter surface-glass rounded-2xl p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-2 w-2 rounded-full bg-cyan-400 shadow-[0_0_10px_#22d3ee]" />
          <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-300">
            Live Execution Topology
          </h2>
          {isStreaming && (
            <span className="rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] text-cyan-300">
              streaming packets
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] text-zinc-400">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-400" /> Executed
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-orange-400" /> Self-Healed
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-400/80" /> Login Skipped
          </span>
          {selectedProvider && (
            <button
              type="button"
              onClick={() => onSelectProvider(null)}
              className="rounded border border-cyan-400/40 bg-cyan-500/15 px-2 py-0.5 text-cyan-200 hover:bg-cyan-500/25"
            >
              Clear filter: {selectedProvider}
            </button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <svg viewBox={`0 0 980 ${height}`} className="min-w-[740px] w-full">
          <defs>
            <filter id="glow-cyan" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Left spine links: Claim -> Split -> Produck */}
          <line
            x1="128"
            y1={centerY}
            x2="174"
            y2={centerY}
            stroke={hasSplit ? '#22d3ee' : 'rgba(255,255,255,0.12)'}
            strokeWidth="2"
            className={isStreaming || hasSplit ? 'anim-flow-dash' : ''}
          />
          <line
            x1="278"
            y1={centerY}
            x2="328"
            y2={centerY}
            stroke={hasDiscover ? '#2dd4bf' : 'rgba(255,255,255,0.12)'}
            strokeWidth="2"
            className={isStreaming || hasDiscover ? 'anim-flow-dash' : ''}
          />

          {/* Router -> Providers -> URL Guard */}
          {providers.length === 0 ? (
            <>
              <line
                x1="436"
                y1={centerY}
                x2="684"
                y2={centerY}
                stroke="rgba(255,255,255,0.15)"
                strokeWidth="2"
                strokeDasharray="5 5"
              />
              <text
                x="560"
                y={centerY - 12}
                textAnchor="middle"
                fill="#71717a"
                fontSize="11"
                fontFamily="JetBrains Mono, monospace"
              >
                {isStreaming ? 'discovering APIs…' : 'no providers invoked'}
              </text>
            </>
          ) : (
            providers.map((p, idx) => {
              const py = providerYs[idx];
              const strokeColor =
                p.state === 'ok'
                  ? '#10b981'
                  : p.state === 'healed'
                    ? '#fb923c'
                    : p.state === 'skipped'
                      ? '#f59e0b'
                      : '#22d3ee';
              const isSelected = selectedProvider === p.id;
              return (
                <g key={p.id}>
                  {/* Curve in from Produck */}
                  <path
                    d={`M 436 ${centerY} C 470 ${centerY}, 470 ${py}, 498 ${py}`}
                    fill="none"
                    stroke={strokeColor}
                    strokeOpacity={p.state === 'skipped' ? 0.55 : 0.85}
                    strokeWidth={isSelected ? 3 : 1.8}
                    strokeDasharray={p.state === 'skipped' ? '4 5' : undefined}
                    className={p.state === 'running' || (isStreaming && p.state !== 'skipped') ? 'anim-flow-dash' : ''}
                  />

                  {/* Curve out to URL Guard (skip nodes dead-end cleanly) */}
                  {p.state !== 'skipped' && (
                    <path
                      d={`M 634 ${py} C 660 ${py}, 660 ${centerY}, 684 ${centerY}`}
                      fill="none"
                      stroke={strokeColor}
                      strokeOpacity={0.8}
                      strokeWidth={isSelected ? 3 : 1.8}
                      className={isStreaming || hasVerdict ? 'anim-flow-dash' : ''}
                    />
                  )}

                  {/* Self-heal loop arc */}
                  {p.state === 'healed' && (
                    <path
                      d={`M 595 ${py - 18} C 595 ${py - 36}, 537 ${py - 36}, 537 ${py - 18}`}
                      fill="none"
                      stroke="#fb923c"
                      strokeWidth="1.6"
                      className="anim-flow-dash"
                    />
                  )}

                  {/* Clickable provider node */}
                  <g
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectProvider(isSelected ? null : p.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectProvider(isSelected ? null : p.id);
                      }
                    }}
                    className="cursor-pointer outline-none"
                  >
                    <rect
                      x="498"
                      y={py - 19}
                      width="136"
                      height="38"
                      rx="10"
                      fill={isSelected ? 'rgba(34,211,238,0.16)' : '#0c111a'}
                      stroke={strokeColor}
                      strokeWidth={isSelected ? 2.2 : 1.2}
                      strokeDasharray={p.state === 'skipped' ? '4 3' : undefined}
                      filter={isSelected ? 'url(#glow-cyan)' : undefined}
                    />
                    <text
                      x="512"
                      y={py - 2}
                      fill={p.state === 'skipped' ? '#fcd34d' : '#f4f4f5'}
                      fontSize="11.5"
                      fontWeight="600"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {p.id.length > 13 ? `${p.id.slice(0, 12)}…` : p.id}
                    </text>
                    <text
                      x="512"
                      y={py + 12}
                      fill="#94a3b8"
                      fontSize="9.5"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {p.state === 'skipped'
                        ? 'login required'
                        : p.state === 'healed'
                          ? '4xx self-healed'
                          : p.latencyMs !== null
                            ? `${p.latencyMs}ms${p.hasQuirks ? ' · quirks' : ''}`
                            : 'executing…'}
                    </text>
                  </g>
                </g>
              );
            })
          )}

          {/* Right spine link: URL Guard -> Verdict */}
          <line
            x1="792"
            y1={centerY}
            x2="842"
            y2={centerY}
            stroke={hasVerdict ? verdictStroke(run.overallVerdict) : 'rgba(255,255,255,0.12)'}
            strokeWidth="2.2"
            className={isStreaming || hasVerdict ? 'anim-flow-dash' : ''}
          />

          {/* Fixed Pipeline Stage Nodes */}
          {stageNodes.map((n) => (
            <g key={n.label}>
              <rect
                x={n.x - 54}
                y={centerY - 26}
                width="108"
                height="52"
                rx="13"
                fill="#0b1019"
                stroke={n.done ? n.color : 'rgba(255,255,255,0.14)'}
                strokeWidth={n.done ? 1.7 : 1}
              />
              <text
                x={n.x}
                y={centerY - 3}
                textAnchor="middle"
                fill={n.done ? '#ffffff' : '#71717a'}
                fontSize="11"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                {n.label}
              </text>
              <text
                x={n.x}
                y={centerY + 13}
                textAnchor="middle"
                fill="#94a3b8"
                fontSize="9.5"
                fontFamily="JetBrains Mono, monospace"
              >
                {n.sub}
              </text>
            </g>
          ))}
        </svg>
      </div>

      {/* Compact status pills underneath for mobile clarity */}
      <div className="mt-2 flex flex-wrap gap-1.5 sm:hidden">
        {providers.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onSelectProvider(selectedProvider === p.id ? null : p.id)}
            className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-black/40 px-2 py-1 font-mono text-[10px] text-zinc-200"
          >
            {p.state === 'ok' && <CheckCircle2 className="h-3 w-3 text-emerald-400" />}
            {p.state === 'healed' && <Wrench className="h-3 w-3 text-orange-400" />}
            {p.state === 'skipped' && <Lock className="h-3 w-3 text-amber-400" />}
            {p.state === 'error' && <XCircle className="h-3 w-3 text-rose-400" />}
            {p.id}
            {p.hasQuirks && <Sparkles className="h-2.5 w-2.5 text-fuchsia-400" />}
          </button>
        ))}
      </div>
    </section>
  );
}